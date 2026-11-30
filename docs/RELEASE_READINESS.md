# Release readiness | Project Renaissance

Reviewed 30 November 2026. Development baseline is main at `490aaec`. The current candidate code is `3dca0c2` in PR #29. Its three mandatory CI jobs passed in run `46454337592`. Vercel preview `dpl_2uvb48zCsh83XFV9v7ZUHjv9coNT` is READY. The production alias still serves `cf97928`.

## Hosted baseline

The linked Supabase migration ledger matches source through 0015. The hosted functions are catalog-import v3, private-file-access v6 and validate-payment-qr v2. The two QR-related versions were deployed with founder authorization and returned expected CORS and unauthorized-request responses. Read-only checks found a private storage bucket, one founder-authorized active role for Auth UUID `82ba2fd7-2665-4689-bda5-86b34b5eb2d7`, one verified TOTP factor and zero enabled payment receivers. The public catalog review found 145 rate records, zero active and zero publicly priced.

## Candidate verification

The local production-mode build, typecheck, 45 tests, catalog dry-run and asset verification passed. Candidate CI passed disposable migrations, RLS, concurrency, Edge Runtime, browser founder AAL1 to AAL2 acceptance, Mode C transactions and demo accessibility checks. Chromium checks exercised Finder selections, marketplace filtering, LaunchSite viewport switching, commerce entry points, signed-out workspace and founder guards, and a malformed service URL at 1440px and 390px. The phone run used Bangla, light theme and reduced motion. The candidate QR registry rejects corrupt PNG compressed pixels and rejects a replaced QR before signed delivery. JPEG and WEBP still receive structural checks, so authorized payment app destination confirmation remains required.

## Commercial release decision

**HOLD — commercial launch paused by founder direction on 30 November 2026.** Keep the existing Vercel project on `w9h-engineering`; do not transfer it to the expired Pro team or promote the candidate to production. Resume release planning only when an eligible commercial hosting plan and the remaining gates below are resolved.

Both production domains returned HTTP 200 in Chromium after the project was returned to `w9h-engineering`. The founder-approved transfer of this same project to `db-x-codex` caused both domains to return `402 DEPLOYMENT_DISABLED` because that team's Pro billing status is `expired`. The project was transferred back and both domains recovered. The current team is Hobby. Supabase lists zero physical backups and PITR is disabled. The branch preview opened without sign-in. Before promotion, resolve commercial hosting billing, protected staging, founder UAT, restore readiness, approved receivers, prices, subscription terms and policy. The founder authorizes commercial activation. See [Founder launch checklist](FOUNDER_LAUNCH_CHECKLIST.md).

## Companion UNI-02 & UNI-01 Documents
- `docs/UNI02_FINAL_RELEASE_HANDOVER.md` — UNI-02 handover, consolidated founder approval requests, and release gates
- `docs/UNI02_VERIFICATION_EVIDENCE.md` — Credential exposure audit (`NOT_EXPOSED`), local test logs, and hosted parity
- `docs/UNI02_EXECUTION_TRACKER.md` — Checkpoint status across UNI2.0 through UNI2.16
- `docs/UNI01_FINAL_HANDOVER.md` — UNI-01 final engineering handover, verification evidence, and remaining founder actions
- `docs/UNI01_CAPABILITY_REUSE_MANIFEST.md` — Cross-repository reuse manifest (NotRealEngine, HOOOPLAAA, Freakin's Studio)
- `docs/UNI01_EXECUTION_TRACKER.md` — Workstream status across UNI-00 through UNI-16
- `docs/POST_MVP_ROADMAP.md` — Scope-frozen post-MVP capabilities
- `docs/AG04_RELEASE_REPORT.md` — Comprehensive release assessment, commercial roadmap, and UAT runbook
- `docs/AG04_FINDINGS_RESOLUTION.md` — Detailed root causes and resolutions for AG4-001 through AG4-015
- `docs/AG04_EXECUTION_TRACKER.md` — Execution status across all workstreams and approval boundaries
- `docs/AG04_TEST_EVIDENCE.md` — Consolidated local and CI test logs, build outputs, and cryptographic proofs
- `docs/AG04_HOSTED_INFRASTRUCTURE_REPORT.md` — Supabase staging and Vercel hosting audit (Pro vs Hobby plan requirements)
- `docs/AG04_ACCEPTANCE_MATRIX.md` — Detailed gate matrix for AG4-G01 through AG4-G34 with evidence levels
- `docs/AG03_MVP_TRACEABILITY_MATRIX.md` — Restored verbatim traceability for canonical requirements MVP-01 through MVP-55
- `docs/AG03_ACCEPTANCE_MATRIX.md` — Restored technical release gate matrix for AG3-G01 through AG3-G35
- `docs/ACCEPTANCE_TRACEABILITY.md` — Cross-directive lineage (`C6` -> `C7` -> `AG-01` -> `AG-02` -> `AG-03` -> `AG-04`)
