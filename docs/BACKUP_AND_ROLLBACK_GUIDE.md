# Backup, recovery and rollback guide

Reviewed 30 November 2026. This is a recovery design and synthetic rehearsal, not evidence that hosted customer data has been exported.

## Current hosted state

- Supabase project `qovpnxibcdwfqltvbsgq` is `ACTIVE_HEALTHY`, Postgres 17.12 in `ap-northeast-2`.
- `supabase backups list` returned `backups: null`; PITR is disabled. The current plan name was not exposed by the read-only CLI, so this guide does not infer it.
- Supabase states that automatic daily database backups are available on Pro, Team and Enterprise projects; Free projects require manual logical exports. Database backups contain Storage metadata, not the stored objects themselves.
- Source migrations cover public schema versions 0001–0015. They do not by themselves recover Auth identities, private Storage bytes, hosted secrets, Edge Function configuration or provider settings.
- No hosted export destination is authorized. No production records or private files were copied.

Official references: [database backups](https://supabase.com/docs/guides/platform/backups), [CLI backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), and [local restore limitations](https://supabase.com/docs/guides/local-development/restoring-downloaded-backup).

## Recovery coverage inventory

| Layer | Required capture | Restore rule | Current evidence |
|---|---|---|---|
| Public business schema | schema, data, grants, functions, triggers, policies, migrations | restore into isolated project first | Synthetic CI rehearsal prepared |
| Orders and finance | orders, payments, receipts, ledger, refunds, subscriptions and allocations | reconcile row counts, totals and state invariants | Mode C + logical snapshot hash |
| Catalog and policy | all 145 rates, services, policy versions and content settings | verify 145 unique disabled source rates | Unit + rehearsal check |
| Auth | users, identities, factors, settings, callback URLs | use supported Supabase recovery/migration; never overwrite managed internals blindly | Dependency retained locally; disaster restore not rehearsed |
| Private Storage | inventory, object bytes, MIME, size and SHA-256 | restore objects separately; database backup alone is insufficient | One encrypted synthetic object round-trip |
| Edge Functions | versioned source, deployed versions and secret names | redeploy source; restore secrets out-of-band | Source-controlled; production config inventory only |
| Hosting | build env names, domains, headers, Git integration | recreate from secured inventory; verify both domains | Read-only inventory only |
| Credentials | DB password, API keys, TOTP recovery, provider tokens | rotate or restore using provider-supported process | Never committed or backed up here |

## Reusable backup workflow

1. Obtain founder approval for an encrypted destination and retention policy.
2. Create an isolated target project before touching the source project.
3. Use the current Supabase CLI procedure to export roles, schema and data. Keep connection strings and passwords in a secret manager or process environment, never a repository file.
4. Stream each output into authenticated encryption or write only on an encrypted volume, then remove plaintext immediately.
5. Export private Storage objects separately through the Storage API. Record bucket, key, MIME, byte length and SHA-256; never rely on `storage.objects` metadata as the file backup.
6. Inventory Auth settings, identity dependencies, callback URLs, Edge Function versions/secret names and hosted configuration. Follow Supabase's supported process for managed schemas.
7. Sign the manifest with SHA-256 values, store it with the encrypted bundle, copy it to the approved off-site destination and verify retrieval.
8. Restore to the isolated target, reapply project configuration and execute the verification gates below.

The CI/local implementation is `scripts/recovery-rehearsal.ts`. It is destructive by design but refuses non-loopback URLs and requires `ALLOW_SYNTHETIC_RESTORE=true` plus a 32-byte out-of-band AES-256-GCM key.

## Synthetic restore rehearsal

The `db-integration` job now runs transactional browser acceptance, uploads a synthetic private object, dumps the local public schema/data/grants, creates hashes, encrypts database and file bundles, deletes them from the disposable stack, restores both, compares the logical and object hashes, verifies 145 catalog records and records actual restore seconds in `recovery-rehearsal-report.json`.

This proves the prepared workflow on representative synthetic business data. It does not prove hosted Auth disaster recovery, all production Storage objects, provider secrets or the proposed four-hour production RTO. Those remain launch gates.

## Proposed objectives for founder approval

- RPO: 24 hours.
- RTO: 4 hours.
- Schedule: encrypted daily backup after commercial activation.
- Initial retention proposal: 7 daily + 4 weekly + 3 monthly copies, subject to storage cost and legal review.
- Restore verification: monthly isolated rehearsal and after every schema or provider recovery change.

These are proposed targets, not achieved guarantees. PITR remains disabled and no hosted backup destination is approved.

## Rollback controls

- Database migrations are forward-only. Never run `supabase db reset` on hosted staging or production. Correct an applied migration with a reviewed later migration.
- Before any hosted migration, verify a retrievable backup and isolated restore, record recovery time, and obtain explicit authorization.
- Frontend rollback: identify the last known-good deployment, verify its environment and source SHA, then use provider rollback/promotion only with founder authorization.
- Security incident: disable affected payment rails, rotate exposed credentials, review `audit_events` and `payment_method_secret_history`, and use the documented founder account recovery process. Do not bypass MFA.
