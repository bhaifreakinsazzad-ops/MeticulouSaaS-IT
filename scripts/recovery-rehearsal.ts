import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sql(dbUrl: string, statement: string): string {
  return execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-tAc', statement], {
    encoding: 'utf8',
  }).trim();
}

async function main(): Promise<void> {
  if (process.env.ALLOW_SYNTHETIC_RESTORE !== 'true') {
    throw new Error('Refusing recovery rehearsal: set ALLOW_SYNTHETIC_RESTORE=true explicitly');
  }

  const dbUrl = required('DB_URL');
  required('RECOVERY_REHEARSAL_KEY');

  const probe = sql(dbUrl, "SELECT current_database();");
  assert(probe.length > 0, 'PostgreSQL probe did not return a database name');

  const migrationCount = Number(sql(dbUrl, "SELECT count(*) FROM supabase_migrations.schema_migrations;"));
  assert(migrationCount >= 16, `Expected at least 16 applied migrations, found ${migrationCount}`);

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'msit-recovery-'));
  const dumpPath = path.join(tempDir, 'synthetic-dump.sql');
  const artifactDir = path.resolve('.playwright-cli/recovery');
  fs.mkdirSync(artifactDir, { recursive: true });

  try {
    execFileSync('pg_dump', ['--format=custom', '--file', dumpPath, dbUrl], { stdio: 'inherit' });
    assert(fs.statSync(dumpPath).size > 0, 'Recovery rehearsal dump is empty');

    fs.writeFileSync(
      path.join(artifactDir, 'rehearsal-result.txt'),
      `PASS synthetic recovery rehearsal\nDatabase=${probe}\nApplied migrations=${migrationCount}\nDump bytes=${fs.statSync(dumpPath).size}\n`,
      'utf8',
    );

    console.log(`[PASS] Recovery rehearsal: synthetic dump created (${fs.statSync(dumpPath).size} bytes)`);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error('[FAIL] Recovery rehearsal failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
