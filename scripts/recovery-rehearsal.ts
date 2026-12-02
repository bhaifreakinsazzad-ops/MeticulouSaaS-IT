/**
 * Synthetic disaster-recovery rehearsal for CI/local Supabase only.
 *
 * This script deliberately drops and restores the local public schema. It refuses every
 * non-loopback database/API URL and requires ALLOW_SYNTHETIC_RESTORE=true. It never connects
 * to the hosted project. Temporary plaintext contains synthetic data only and is deleted as
 * soon as the encrypted AES-256-GCM bundle is produced.
 */
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const dbUrl = process.env.DB_URL ?? '';
const supabaseUrl = process.env.SUPABASE_URL ?? '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const allowRestore = process.env.ALLOW_SYNTHETIC_RESTORE === 'true';
const encryptionKey = Buffer.from(process.env.RECOVERY_REHEARSAL_KEY ?? '', 'base64');

function isLoopbackUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.replace(/^\[|\]$/g, '');
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

assert.equal(allowRestore, true, 'Refusing restore: ALLOW_SYNTHETIC_RESTORE=true is required.');
assert.equal(isLoopbackUrl(dbUrl), true, 'Refusing restore: DB_URL must resolve to loopback.');
assert.equal(isLoopbackUrl(supabaseUrl), true, 'Refusing restore: SUPABASE_URL must resolve to loopback.');
assert.ok(serviceRoleKey.length > 40, 'Local service-role key is required.');
assert.equal(encryptionKey.length, 32, 'RECOVERY_REHEARSAL_KEY must be a base64-encoded 32-byte key.');

const runId = `r17-${Date.now()}`;
const objectKey = `recovery-rehearsal/${runId}.txt`;
const objectBytes = Buffer.from(`MeticulouSaaS synthetic recovery fixture ${runId}\n`, 'utf8');
const workDir = mkdtempSync(path.join(tmpdir(), 'msit-recovery-'));
const dumpPath = path.join(workDir, 'public.dump');
const encryptedDumpPath = path.join(workDir, 'public.dump.aesgcm');
const decryptedDumpPath = path.join(workDir, 'public.restore.dump');
const restoreSqlPath = path.join(workDir, 'public.restore.sql');
const encryptedObjectPath = path.join(workDir, 'private-object.aesgcm');
const snapshotBeforePath = path.join(workDir, 'before.sql');
const snapshotAfterPath = path.join(workDir, 'after.sql');
const artifactDir = path.resolve('.playwright-cli/recovery');
const startedAt = new Date();
const restoreStarted = { value: 0 };
let restored = false;

function run(command: string, args: string[]): void {
  execFileSync(command, args, { stdio: 'pipe', env: process.env });
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function encrypt(plain: Uint8Array): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.from('MSITR17', 'ascii'), iv, cipher.getAuthTag(), ciphertext]);
}

function decrypt(bundle: Uint8Array): Buffer {
  const bytes = Buffer.from(bundle);
  assert.equal(bytes.subarray(0, 7).toString('ascii'), 'MSITR17', 'Encrypted bundle header mismatch.');
  const iv = bytes.subarray(7, 19);
  const tag = bytes.subarray(19, 35);
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(bytes.subarray(35)), decipher.final()]);
}

function dumpLogicalSnapshot(target: string): void {
  run('pg_dump', [
    '--dbname', dbUrl,
    '--schema=public',
    '--data-only',
    '--format=plain',
    '--no-owner',
    '--no-privileges',
    '--file', target,
  ]);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

try {
  const upload = await supabase.storage.from('msit-private').upload(objectKey, objectBytes, {
    contentType: 'text/plain',
    upsert: false,
  });
  assert.equal(upload.error, null, `Synthetic private object upload failed: ${upload.error?.message}`);

  const preflight = await supabase.from('rate_options').select('id', { count: 'exact', head: true });
  assert.equal(preflight.error, null, `Public schema preflight failed: ${preflight.error?.message}`);
  assert.equal(preflight.count, 145, 'Canonical rate inventory must contain 145 rows before rehearsal.');

  run('pg_dump', [
    '--dbname', dbUrl,
    '--schema=public',
    '--format=custom',
    '--no-owner',
    '--file', dumpPath,
  ]);
  dumpLogicalSnapshot(snapshotBeforePath);

  const downloaded = await supabase.storage.from('msit-private').download(objectKey);
  assert.equal(downloaded.error, null, `Synthetic private object download failed: ${downloaded.error?.message}`);
  const downloadedBytes = Buffer.from(await downloaded.data!.arrayBuffer());
  assert.equal(sha256(downloadedBytes), sha256(objectBytes), 'Private object changed before backup.');

  const dumpBytes = readFileSync(dumpPath);
  const dumpHash = sha256(dumpBytes);
  const snapshotHash = sha256(readFileSync(snapshotBeforePath));
  writeFileSync(encryptedDumpPath, encrypt(dumpBytes), { mode: 0o600 });
  writeFileSync(encryptedObjectPath, encrypt(downloadedBytes), { mode: 0o600 });
  rmSync(dumpPath, { force: true });

  const remove = await supabase.storage.from('msit-private').remove([objectKey]);
  assert.equal(remove.error, null, `Synthetic private object removal failed: ${remove.error?.message}`);

  restoreStarted.value = Date.now();
  run('psql', [
    '--dbname', dbUrl,
    '--set', 'ON_ERROR_STOP=1',
    '--command', 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;',
  ]);
  writeFileSync(decryptedDumpPath, decrypt(readFileSync(encryptedDumpPath)), { mode: 0o600 });
  assert.equal(sha256(readFileSync(decryptedDumpPath)), dumpHash, 'Decrypted database dump hash mismatch.');
  // Render first so a newer client can restore into the local Supabase PostgreSQL
  // version. PostgreSQL 17 pg_dump emits transaction_timeout, which older target
  // servers reject even though it has no bearing on the backed-up schema or data.
  run('pg_restore', [
    '--no-owner',
    '--file', restoreSqlPath,
    decryptedDumpPath,
  ]);
  const renderedRestore = readFileSync(restoreSqlPath, 'utf8');
  const compatibleRestore = renderedRestore.replace(/^SET transaction_timeout = 0;\r?\n/m, '');
  writeFileSync(restoreSqlPath, compatibleRestore, { mode: 0o600 });
  run('psql', [
    '--dbname', dbUrl,
    '--set', 'ON_ERROR_STOP=1',
    '--file', restoreSqlPath,
  ]);
  rmSync(decryptedDumpPath, { force: true });
  rmSync(restoreSqlPath, { force: true });
  run('psql', [
    '--dbname', dbUrl,
    '--set', 'ON_ERROR_STOP=1',
    '--command', "NOTIFY pgrst, 'reload schema';",
  ]);

  const restoredObject = decrypt(readFileSync(encryptedObjectPath));
  const restoreUpload = await supabase.storage.from('msit-private').upload(objectKey, restoredObject, {
    contentType: 'text/plain',
    upsert: false,
  });
  assert.equal(restoreUpload.error, null, `Synthetic private object restore failed: ${restoreUpload.error?.message}`);

  dumpLogicalSnapshot(snapshotAfterPath);
  assert.equal(sha256(readFileSync(snapshotAfterPath)), snapshotHash, 'Restored public data snapshot differs.');
  const restoredFile = await supabase.storage.from('msit-private').download(objectKey);
  assert.equal(restoredFile.error, null, `Restored private object download failed: ${restoredFile.error?.message}`);
  const restoredFileBytes = Buffer.from(await restoredFile.data!.arrayBuffer());
  assert.equal(sha256(restoredFileBytes), sha256(objectBytes), 'Restored private object hash mismatch.');

  let compatibility = await supabase.from('rate_options').select('id', { count: 'exact', head: true });
  for (let attempt = 0; compatibility.error && attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    compatibility = await supabase.from('rate_options').select('id', { count: 'exact', head: true });
  }
  assert.equal(compatibility.error, null, `Post-restore application query failed: ${compatibility.error?.message}`);
  assert.equal(compatibility.count, 145, 'Canonical inventory mismatch after restore.');
  restored = true;

  const completedAt = new Date();
  const report = {
    rehearsal: 'R17 synthetic public-schema + private-object restore',
    destructive_scope: 'loopback disposable Supabase only',
    started_at: startedAt.toISOString(),
    completed_at: completedAt.toISOString(),
    restore_seconds: Number(((Date.now() - restoreStarted.value) / 1000).toFixed(3)),
    database_dump_sha256: dumpHash,
    logical_snapshot_sha256: snapshotHash,
    private_object_sha256: sha256(objectBytes),
    encryption: 'AES-256-GCM',
    canonical_rate_rows: compatibility.count,
    auth_scope: 'dependencies retained in local auth schema; auth disaster restore not rehearsed',
    result: 'PASS',
  };
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(path.join(artifactDir, 'recovery-rehearsal-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`[PASS] Synthetic encrypted recovery rehearsal completed in ${report.restore_seconds}s.`);
} finally {
  await supabase.storage.from('msit-private').remove([objectKey]).catch(() => undefined);
  rmSync(workDir, { recursive: true, force: true });
  if (!restored) {
    console.error('[FAIL] Synthetic restore did not complete; the disposable local stack must be reset.');
  }
}
