import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface MigrationDescriptor {
  version: number;
  versionTag: string;
  fileName: string;
  fullPath: string;
}

export interface UpgradeBaselinePlan {
  baselineVersion: number;
  latestVersion: number;
  baselineLabel: string;
  heldBackMigrations: MigrationDescriptor[];
  baselineMigrations: MigrationDescriptor[];
}

export interface ExcludedMigrationStash {
  stashDir: string;
  entries: Array<{ migration: MigrationDescriptor; stashedPath: string }>;
  restoreOneChronological: () => MigrationDescriptor | null;
  restoreAll: () => void;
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
    const versionTag = match[1];
    const version = Number.parseInt(versionTag, 10);
    if (seenVersions.has(version)) {
      throw new Error(`Duplicate migration sequence number: ${versionTag}`);
    }
    seenVersions.add(version);
    list.push({
      version,
      versionTag,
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
  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  const latestVersion = ordered[ordered.length - 1].version;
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
    const baselineMigrations = ordered.filter((m) => m.version <= baselineVersion);
    const heldBackMigrations = ordered.filter((m) => m.version > baselineVersion);
    const padB = String(baselineVersion).padStart(4, '0');
    const padLatest = String(latestVersion).padStart(4, '0');
    return {
      baselineVersion,
      latestVersion,
      baselineLabel: `0001..${padB} -> ${padLatest}`,
      baselineMigrations,
      heldBackMigrations,
    };
  });
}

/**
 * Temporarily moves held-back migrations (> baselineVersion) out of the active
 * migrations directory into a temporary stash so a historical baseline can be
 * initialized cleanly, then exposes chronological restoration one migration
 * at a time (or full rollback restoration on error/exit).
 */
export function excludeNewerMigrationsTemporarily(plan: UpgradeBaselinePlan): ExcludedMigrationStash {
  const stashDir = fs.mkdtempSync(path.join(os.tmpdir(), `msit-upgrade-b${plan.baselineVersion}-`));
  const sortedHeldBack = [...plan.heldBackMigrations].sort((a, b) => a.version - b.version);
  const entries: Array<{ migration: MigrationDescriptor; stashedPath: string }> = [];

  const restoreAll = () => {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      if (fs.existsSync(entry.stashedPath) && !fs.existsSync(entry.migration.fullPath)) {
        fs.renameSync(entry.stashedPath, entry.migration.fullPath);
      }
    }
    entries.length = 0;
    try {
      fs.rmSync(stashDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  };

  try {
    for (const mig of sortedHeldBack) {
      const stashedPath = path.join(stashDir, mig.fileName);
      fs.renameSync(mig.fullPath, stashedPath);
      entries.push({ migration: mig, stashedPath });
    }
  } catch (err) {
    restoreAll();
    throw err;
  }

  let cursor = 0;
  const restoreOneChronological = (): MigrationDescriptor | null => {
    while (cursor < entries.length) {
      const entry = entries[cursor];
      cursor += 1;
      if (fs.existsSync(entry.stashedPath) && !fs.existsSync(entry.migration.fullPath)) {
        fs.renameSync(entry.stashedPath, entry.migration.fullPath);
      }
      return entry.migration;
    }
    return null;
  };

  return {
    stashDir,
    entries,
    restoreOneChronological,
    restoreAll,
  };
}

/**
 * Generates schema-compatible synthetic rows for a given historical baseline version
 * including a verified payment, immutable ledger credit, and receipt so upgrade verification
 * proves live financial & ledger integrity across chronological forward migrations.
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

INSERT INTO public.orders (
  id, order_code, owner_id, business_name, state, lines,
  one_time_total_minor, recurring_monthly_total_minor, total_payable_minor,
  verified_paid_minor, balance_due_minor, policy_version, policy_accepted_at_utc,
  brief_summary, is_demo
) VALUES (
  '00000000-0000-0000-0000-000000000913',
  'MSIT-UPGRADE-PAID-901',
  '00000000-0000-0000-0000-000000000901',
  'Upgrade Survival Business',
  'CONFIRMED',
  '[]'::jsonb,
  149900, 0, 149900, 149900, 0,
  'MSIT-POLICY-v1', now(),
  'Synthetic settled order verifying ledger integrity across upgrades',
  false
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.payment_submissions (
  id, order_id, owner_id, method_id, reference_raw, reference_normalized,
  submitted_amount_minor, expected_amount_minor, verified_amount_minor,
  status, mismatch_type, reviewed_at_utc, review_note, review_actor_id, idempotency_key
) VALUES (
  '00000000-0000-0000-0000-000000000914',
  '00000000-0000-0000-0000-000000000913',
  '00000000-0000-0000-0000-000000000901',
  'bkash',
  'UPGRADE-REF-901',
  'UPGRADEREF901',
  149900, 149900, 149900,
  'VERIFIED', 'EXACT', now(),
  'Baseline verified payment for ledger upgrade integrity',
  '00000000-0000-0000-0000-000000000901',
  'upgrade-seed-pay-901'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.verified_ledger_entries (
  id, order_id, payment_id, entry_type, amount_minor, note, actor_id
) VALUES (
  '00000000-0000-0000-0000-000000000915',
  '00000000-0000-0000-0000-000000000913',
  '00000000-0000-0000-0000-000000000914',
  'CREDIT_VERIFIED',
  149900,
  'Baseline ledger credit preserved across upgrades',
  '00000000-0000-0000-0000-000000000901'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.receipts (
  id, receipt_number, order_id, payment_id, owner_id, verified_amount_minor, currency, watermark
) VALUES (
  '00000000-0000-0000-0000-000000000916',
  'RCPT-UPGRADE-901',
  '00000000-0000-0000-0000-000000000913',
  '00000000-0000-0000-0000-000000000914',
  '00000000-0000-0000-0000-000000000901',
  149900,
  'BDT',
  'VERIFIED_PAYMENT_RECEIPT'
) ON CONFLICT (id) DO NOTHING;
`;

  const extraSql: string[] = [];

  if (baselineVersion >= 6) {
    extraSql.push(`
INSERT INTO public.verified_payment_references (
  method_id, reference_normalized, payment_id, order_id
) VALUES (
  'bkash',
  'UPGRADEREF901',
  '00000000-0000-0000-0000-000000000914',
  '00000000-0000-0000-0000-000000000913'
) ON CONFLICT (method_id, reference_normalized) DO NOTHING;`);
  }

  if (baselineVersion >= 17) {
    extraSql.push(`
UPDATE public.content_settings
SET public_contact_enabled = false,
    public_contact_email = 'draft-contact-before-upgrade@example.invalid',
    public_contact_whatsapp_url = 'https://wa.me/8801700000901',
    public_contact_hours = '09:00-18:00 BST'
WHERE id = 1;`);
  }

  // Reproduce the observed hosted drift on the 0019 historical baseline.
  // This executes exclusively inside the disposable migration-upgrade harness.
  if (baselineVersion === 19) {
    extraSql.push(`
DROP POLICY IF EXISTS content_settings_public_read ON public.content_settings;
CREATE POLICY content_settings_public_read ON public.content_settings FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.content_settings TO anon, authenticated;
`);
  }

  return extraSql.length > 0 ? `${baseUserAndOrderSql}\n${extraSql.join('\n')}\n` : baseUserAndOrderSql;
}

export function buildPostUpgradeAssertionSql(
  baselineVersion: number,
  expectedVersionTags: string[] = [],
): string {
  const safeVersionLiterals = expectedVersionTags
    .filter((tag) => /^\d{4}$/.test(tag))
    .map((tag) => `'${tag}'`);

  const migrationRegistryCheck =
    safeVersionLiterals.length > 0
      ? `
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    SELECT count(*) INTO v_missing_mig_cnt
    FROM unnest(ARRAY[${safeVersionLiterals.join(', ')}]) AS expected(ver)
    WHERE NOT EXISTS (
      SELECT 1 FROM supabase_migrations.schema_migrations sm WHERE sm.version = expected.ver
    );
    IF v_missing_mig_cnt > 0 THEN
      RAISE EXCEPTION 'Missing % expected migration version(s) in supabase_migrations.schema_migrations', v_missing_mig_cnt;
    END IF;
  END IF;`
      : '';

  const resealCheck = expectedVersionTags.includes('0020') ? `
  IF has_table_privilege('anon', 'public.content_settings', 'SELECT')
    OR has_any_column_privilege('anon', 'public.content_settings', 'SELECT') THEN
    RAISE EXCEPTION 'Raw content_settings grant drift survived migration 0020';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'content_settings' AND cmd IN ('SELECT', 'ALL')
    AND policyname <> 'content_settings_founder_only_read') THEN
    RAISE EXCEPTION 'Raw content_settings policy drift survived migration 0020';
  END IF;
  ` : '';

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

  const hardening0021Check = expectedVersionTags.includes('0021') ? `
  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY[
      'msit_payload_hash',
      'msit_guard_notification_update',
      'msit_prevent_immutable_mutation',
      'msit_sanitize_commercial_context'
    ]) AS expected(proname)
    WHERE NOT EXISTS (
      SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = expected.proname
        AND COALESCE(array_to_string(p.proconfig, ','), '') LIKE '%search_path=%'
    )
  ) THEN
    RAISE EXCEPTION 'Hardened function missing explicit search_path after migration 0021';
  END IF;
  IF (public.msit_sanitize_commercial_context('{"dept":"W","evil":"bad"}'::jsonb) ? 'evil')
     OR (public.msit_sanitize_commercial_context('{"dept":"W","evil":"bad"}'::jsonb) ->> 'dept') IS DISTINCT FROM 'W' THEN
    RAISE EXCEPTION 'msit_sanitize_commercial_context failed allowlist key stripping after migration 0021';
  END IF;
  ` : '';

  return `
DO $$
DECLARE
  v_missing_mig_cnt integer := 0;
  v_ledger_net bigint := 0;
  v_paid_order_verified bigint := 0;
  v_receipt_amt bigint := 0;
  v_bad_balance_cnt integer := 0;
BEGIN
  ${migrationRegistryCheck}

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
    RAISE EXCEPTION 'Pre-upgrade unpaid order failed to survive schema upgrade';
  END IF;

  -- Financial & ledger integrity verification across upgrades
  SELECT verified_paid_minor INTO v_paid_order_verified
  FROM public.orders
  WHERE id = '00000000-0000-0000-0000-000000000913' AND order_code = 'MSIT-UPGRADE-PAID-901';
  IF NOT FOUND OR v_paid_order_verified <> 149900 THEN
    RAISE EXCEPTION 'Pre-upgrade settled order ledger balance altered unexpectedly (got %)', v_paid_order_verified;
  END IF;

  SELECT COALESCE(SUM(
    CASE WHEN entry_type = 'CREDIT_VERIFIED' THEN amount_minor ELSE -amount_minor END
  ), 0) INTO v_ledger_net
  FROM public.verified_ledger_entries
  WHERE order_id = '00000000-0000-0000-0000-000000000913';
  IF v_ledger_net <> v_paid_order_verified THEN
    RAISE EXCEPTION 'Ledger entry net (%) diverges from order verified_paid_minor (%) after upgrade', v_ledger_net, v_paid_order_verified;
  END IF;

  SELECT verified_amount_minor INTO v_receipt_amt
  FROM public.receipts
  WHERE id = '00000000-0000-0000-0000-000000000916' AND receipt_number = 'RCPT-UPGRADE-901';
  IF NOT FOUND OR v_receipt_amt <> 149900 THEN
    RAISE EXCEPTION 'Pre-upgrade watermarked receipt corrupted during upgrade (got %)', v_receipt_amt;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.verified_payment_references
    WHERE method_id = 'bkash' AND reference_normalized = 'UPGRADEREF901'
  ) THEN
    RAISE EXCEPTION 'Missing backfilled verified_payment_references lock row after upgrade';
  END IF;

  SELECT count(*) INTO v_bad_balance_cnt
  FROM public.orders
  WHERE verified_paid_minor + balance_due_minor - COALESCE(overpayment_minor, 0) <> total_payable_minor;
  IF v_bad_balance_cnt > 0 THEN
    RAISE EXCEPTION 'Order accounting identity violated on % row(s) after upgrade', v_bad_balance_cnt;
  END IF;

  IF to_regclass('public.published_content_settings') IS NULL THEN
    RAISE EXCEPTION 'Missing published_content_settings after migration up';
  END IF;
  IF to_regclass('public.engagement_requirements') IS NULL THEN
    RAISE EXCEPTION 'Missing engagement_requirements after migration up';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.engagement_requirements
    WHERE order_id = '00000000-0000-0000-0000-000000000912'
  ) THEN
    RAISE EXCEPTION 'Pre-upgrade order failed to receive engagement_requirements backfill';
  END IF;

  ${contactCheck}
  ${resealCheck}
  ${hardening0021Check}
END $$;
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
  const expectedVersionTags = migrations.map((m) => m.versionTag);
  const planOnly = args.includes('--plan-only') || args.includes('--dry-run');

  console.log(
    `[verify-migration-upgrades] Discovered ${migrations.length} monotonic migrations (0001..${migrations[migrations.length - 1].versionTag}).`,
  );
  for (const plan of plans) {
    console.log(
      `  - Baseline ${plan.baselineLabel}: ${plan.baselineMigrations.length} initial, ${plan.heldBackMigrations.length} applied chronologically via supabase migration up`,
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
    console.log(`\n[verify-migration-upgrades] Executing version-aware upgrade path ${plan.baselineLabel}...`);
    const stash = excludeNewerMigrationsTemporarily(plan);

    const signalHandler = (sig: string) => {
      stash.restoreAll();
      process.exit(sig === 'SIGINT' ? 130 : 143);
    };
    process.once('SIGINT', signalHandler);
    process.once('SIGTERM', signalHandler);

    try {
      execFileSync('supabase', ['db', 'reset'], { stdio: 'inherit' });
      const dbUrl = resolveSupabaseDbUrl();
      runPsqlSql(dbUrl, buildSyntheticBaselineSeedSql(plan.baselineVersion));

      // Apply each excluded migration chronologically in version order
      let nextMigration = stash.restoreOneChronological();
      while (nextMigration) {
        console.log(`[verify-migration-upgrades] Applying chronological migration ${nextMigration.fileName}...`);
        execFileSync('supabase', ['migration', 'up'], { stdio: 'inherit' });
        nextMigration = stash.restoreOneChronological();
      }

      runPsqlSql(dbUrl, buildPostUpgradeAssertionSql(plan.baselineVersion, expectedVersionTags));

      execFileSync(
        'psql',
        [dbUrl, '-v', 'ON_ERROR_STOP=1', '-c', "SET msit.allow_smoke_test = 'true';", '-f', smokePath],
        { stdio: 'inherit' },
      );
      console.log(`[verify-migration-upgrades] PASSED ${plan.baselineLabel}.`);
    } finally {
      process.off('SIGINT', signalHandler);
      process.off('SIGTERM', signalHandler);
      stash.restoreAll();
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
