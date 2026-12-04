import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface MigrationDescriptor {
  version: number;
  fileName: string;
  fullPath: string;
}

export interface UpgradeBaselinePlan {
  baselineVersion: number;
  baselineLabel: string;
  heldBackMigrations: MigrationDescriptor[];
  baselineMigrations: MigrationDescriptor[];
}

const MIGRATION_FILE_RE = /^(\d{4})_([a-z0-9_]+)\.sql$/;

export function discoverMigrations(migrationsDir = path.resolve('supabase/migrations')): MigrationDescriptor[] {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }
  const rawFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const list: MigrationDescriptor[] = [];
  const seenVersions = new Set<number>();

  for (const fileName of rawFiles) {
    const match = MIGRATION_FILE_RE.exec(fileName);
    if (!match) {
      throw new Error(`Invalid migration filename format "${fileName}" — expected NNNN_snake_case.sql`);
    }
    const version = Number.parseInt(match[1], 10);
    if (seenVersions.has(version)) {
      throw new Error(`Duplicate migration sequence number: ${match[1]}`);
    }
    seenVersions.add(version);
    list.push({
      version,
      fileName,
      fullPath: path.join(migrationsDir, fileName),
    });
  }

  list.sort((a, b) => a.version - b.version);

  for (let i = 0; i < list.length; i += 1) {
    const expected = i + 1;
    if (list[i].version !== expected) {
      throw new Error(
        `Non-monotonic or gapped migration sequence at index ${i}: expected ${String(expected).padStart(4, '0')}, found ${list[i].fileName}`,
      );
    }
  }

  return list;
}

export function planUpgradeBaselines(
  migrations: MigrationDescriptor[],
  requestedBaselines: number[] = [5, 16, 17],
): UpgradeBaselinePlan[] {
  if (migrations.length === 0) {
    throw new Error('No migrations discovered.');
  }
  const latestVersion = migrations[migrations.length - 1].version;
  const baselineSet = new Set<number>();
  for (const b of requestedBaselines) {
    if (b >= 1 && b < latestVersion) {
      baselineSet.add(b);
    }
  }
  if (latestVersion > 1) {
    baselineSet.add(latestVersion - 1);
  }

  const orderedBaselines = Array.from(baselineSet).sort((a, b) => a - b);
  return orderedBaselines.map((baselineVersion) => {
    const baselineMigrations = migrations.filter((m) => m.version <= baselineVersion);
    const heldBackMigrations = migrations.filter((m) => m.version > baselineVersion);
    const padB = String(baselineVersion).padStart(4, '0');
    const padLatest = String(latestVersion).padStart(4, '0');
    return {
      baselineVersion,
      baselineLabel: `0001..${padB} -> ${padLatest}`,
      baselineMigrations,
      heldBackMigrations,
    };
  });
}

/**
 * Generates schema-compatible synthetic rows for a given historical baseline version
 * so upgrade verification proves live data survival across forward migrations.
 */
export function buildSyntheticBaselineSeedSql(baselineVersion: number): string {
  const baseUserAndOrderSql = `
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES (
  '00000000-0000-0000-0000-000000000901',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'upgrade-probe-customer@example.invalid',
  'upgrade-probe-pw',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.businesses (owner_id, business_name, industry)
VALUES ('00000000-0000-0000-0000-000000000901', 'Upgrade Survival Business', 'Technology')
ON CONFLICT (owner_id) DO NOTHING;

INSERT INTO public.quotes (
  id, quote_code, owner_id, business_name, state, items, brief_notes, expires_at_utc, is_demo
) VALUES (
  '00000000-0000-0000-0000-000000000911',
  'QT-UPGRADE-901',
  '00000000-0000-0000-0000-000000000901',
  'Upgrade Survival Business',
  'REQUESTED',
  '[]'::jsonb,
  'Synthetic baseline quote preserved across schema upgrade',
  now() + interval '14 days',
  false
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.orders (
  id, order_code, owner_id, business_name, state, lines,
  one_time_total_minor, recurring_monthly_total_minor, total_payable_minor,
  verified_paid_minor, balance_due_minor, policy_version, policy_accepted_at_utc,
  brief_summary, is_demo
) VALUES (
  '00000000-0000-0000-0000-000000000912',
  'MSIT-UPGRADE-901',
  '00000000-0000-0000-0000-000000000901',
  'Upgrade Survival Business',
  'AWAITING_PAYMENT',
  '[]'::jsonb,
  149900, 0, 149900, 0, 149900,
  'MSIT-POLICY-v1', now(),
  'Synthetic baseline order preserved across schema upgrade',
  false
) ON CONFLICT (id) DO NOTHING;
`;

  if (baselineVersion >= 17) {
    return `${baseUserAndOrderSql}
UPDATE public.content_settings
SET public_contact_enabled = false,
    public_contact_email = 'draft-contact-before-upgrade@example.invalid',
    public_contact_whatsapp_url = 'https://wa.me/8801700000901',
    public_contact_hours = '09:00-18:00 BST'
WHERE id = 1;
`;
  }
  return baseUserAndOrderSql;
}

export function buildPostUpgradeAssertionSql(baselineVersion: number): string {
  const contactCheck =
    baselineVersion >= 17
      ? `
  IF NOT EXISTS (
    SELECT 1 FROM public.content_settings
    WHERE id = 1
      AND public_contact_enabled = false
      AND public_contact_email = 'draft-contact-before-upgrade@example.invalid'
  ) THEN
    RAISE EXCEPTION 'Draft contact settings modified unexpectedly during upgrade';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.published_content_settings
    WHERE id = 1 AND public_contact_email IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Disabled public_contact_enabled must publish NULL public_contact_email after 0018+ upgrade';
  END IF;`
      : '';

  return `
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.quotes
    WHERE id = '00000000-0000-0000-0000-000000000911' AND quote_code = 'QT-UPGRADE-901'
  ) THEN
    RAISE EXCEPTION 'Pre-upgrade quote failed to survive schema upgrade';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.orders
    WHERE id = '00000000-0000-0000-0000-000000000912' AND order_code = 'MSIT-UPGRADE-901'
  ) THEN
    RAISE EXCEPTION 'Pre-upgrade order failed to survive schema upgrade';
  END IF;
  IF to_regclass('public.published_content_settings') IS NULL THEN
    RAISE EXCEPTION 'Missing published_content_settings after migration up';
  END IF;
  IF to_regclass('public.engagement_requirements') IS NULL THEN
    RAISE EXCEPTION 'Missing engagement_requirements after migration up';
  END IF;
  ${contactCheck}
END $$;

-- Clean synthetic probe rows before smoke suite runs
DELETE FROM public.orders WHERE id = '00000000-0000-0000-0000-000000000912';
DELETE FROM public.quotes WHERE id = '00000000-0000-0000-0000-000000000911';
DELETE FROM public.businesses WHERE owner_id = '00000000-0000-0000-0000-000000000901';
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000000901';
`;
}

function resolveSupabaseDbUrl(): string {
  if (process.env.DB_URL) return process.env.DB_URL;
  const envOut = execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8' });
  for (const line of envOut.split(/\r?\n/)) {
    if (line.startsWith('DB_URL=')) {
      return line.slice('DB_URL='.length).replace(/^"|"$/g, '').trim();
    }
  }
  throw new Error('Could not resolve DB_URL from supabase status -o env');
}

function runPsqlSql(dbUrl: string, sql: string, extraArgs: string[] = []): void {
  execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', ...extraArgs], {
    input: sql,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

function runUpgradeVerificationCli(args: string[]): void {
  const migrationsDir = path.resolve('supabase/migrations');
  const migrations = discoverMigrations(migrationsDir);
  const plans = planUpgradeBaselines(migrations);
  const planOnly = args.includes('--plan-only') || args.includes('--dry-run');

  console.log(`[verify-migration-upgrades] Discovered ${migrations.length} monotonic migrations (0001..${String(migrations[migrations.length - 1].version).padStart(4, '0')}).`);
  for (const plan of plans) {
    console.log(
      `  - Baseline ${plan.baselineLabel}: ${plan.baselineMigrations.length} initial, ${plan.heldBackMigrations.length} upgraded via supabase migration up`,
    );
  }

  if (planOnly) {
    console.log('[verify-migration-upgrades] --plan-only verified without DB execution.');
    return;
  }

  const smokePath = path.resolve('supabase/tests/rls_and_ledger_smoke.sql');
  if (!fs.existsSync(smokePath)) {
    throw new Error(`Smoke SQL suite not found: ${smokePath}`);
  }

  for (const plan of plans) {
    console.log(`\n[verify-migration-upgrades] Executing upgrade path ${plan.baselineLabel}...`);
    const stashDir = fs.mkdtempSync(path.join(os.tmpdir(), `msit-upgrade-b${plan.baselineVersion}-`));
    const movedFiles: Array<{ from: string; to: string }> = [];

    const restoreHeldBack = () => {
      for (const entry of movedFiles.reverse()) {
        if (fs.existsSync(entry.to) && !fs.existsSync(entry.from)) {
          fs.renameSync(entry.to, entry.from);
        }
      }
      movedFiles.length = 0;
      try {
        fs.rmSync(stashDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    };

    const signalHandler = (sig: string) => {
      restoreHeldBack();
      process.exit(sig === 'SIGINT' ? 130 : 143);
    };
    process.once('SIGINT', signalHandler);
    process.once('SIGTERM', signalHandler);

    try {
      for (const mig of plan.heldBackMigrations) {
        const stashed = path.join(stashDir, mig.fileName);
        fs.renameSync(mig.fullPath, stashed);
        movedFiles.push({ from: mig.fullPath, to: stashed });
      }

      execFileSync('supabase', ['db', 'reset'], { stdio: 'inherit' });
      const dbUrl = resolveSupabaseDbUrl();
      runPsqlSql(dbUrl, buildSyntheticBaselineSeedSql(plan.baselineVersion));

      restoreHeldBack();
      execFileSync('supabase', ['migration', 'up'], { stdio: 'inherit' });
      runPsqlSql(dbUrl, buildPostUpgradeAssertionSql(plan.baselineVersion));

      execFileSync(
        'psql',
        [dbUrl, '-v', 'ON_ERROR_STOP=1', '-c', "SET msit.allow_smoke_test = 'true';", '-f', smokePath],
        { stdio: 'inherit' },
      );
      console.log(`[verify-migration-upgrades] PASSED ${plan.baselineLabel}.`);
    } finally {
      process.off('SIGINT', signalHandler);
      process.off('SIGTERM', signalHandler);
      restoreHeldBack();
    }
  }
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  runUpgradeVerificationCli(process.argv.slice(2));
}
