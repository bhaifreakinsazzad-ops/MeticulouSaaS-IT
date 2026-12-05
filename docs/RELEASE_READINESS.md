# Release readiness | Project Renaissance

Reviewed 30 November 2026. PR #29 remains the feature-branch candidate. R17 adds genuine visible-control transactional acceptance, trusted PNG-only receiver QR decoding, private proof inspection and an encrypted synthetic restore rehearsal. Final candidate SHA, CI run and preview are pending the R17 push. The production alias remains unchanged at `cf97928`.

## Hosted baseline

The linked Supabase migration ledger matches source through 0015. The hosted functions are catalog-import v3, private-file-access v6 and validate-payment-qr v2. The two QR-related versions were deployed with founder authorization and returned expected CORS and unauthorized-request responses. Read-only checks found a private storage bucket, one founder-authorized active role for Auth UUID `82ba2fd7-2665-4689-bda5-86b34b5eb2d7`, one verified TOTP factor and zero enabled payment receivers. The public catalog review found 145 rate records, zero active and zero publicly priced.

## Candidate verification

Local typecheck and all 45 unit/static tests pass. Final CI remains pending. The R17 Mode C script now operates visible forms/buttons for checkout, proof upload, payment verification, fulfillment, delivery/revision, quote/support, subscription renewal and refund reconciliation against disposable Supabase. It also covers customer admin denial, fresh founder AAL1 denial/AAL2 elevation and malformed/expired/current TOTP. Trusted receiver QR publication now accepts PNG only and performs bounded decompression, dimension/size checks, SHA-256 registration and replacement detection; disguised JPEG/WEBP and corrupt PNG payloads fail closed. QR decoding does not prove receiver ownership, which remains a founder/provider verification gate.

## Commercial release decision

**HOLD — commercial launch paused by founder direction on 30 November 2026.** Keep the existing Vercel project on `w9h-engineering`; do not transfer it to the expired Pro team or promote the candidate to production. Resume release planning only when an eligible commercial hosting plan and the remaining gates below are resolved.

Both production domains recovered after the project returned to `w9h-engineering`. The attempted move to expired `db-x-codex` caused `402 DEPLOYMENT_DISABLED`; do not repeat it. Current Vercel scope is Hobby, whose terms restrict use to personal/non-commercial projects. Supabase currently reports no physical backup listing and PITR disabled. A localhost-only encrypted synthetic restore is prepared, but hosted backup destination/restore, Auth recovery and complete private Storage recovery remain open. Protected hosted staging, actual founder UAT, host selection, receivers, prices, subscription terms, legal/privacy review and explicit HOLD lift remain required. See the [launch checklist](FOUNDER_LAUNCH_CHECKLIST.md) and [R17 decision package](R17_COMMERCIAL_DECISION_PACKAGE.md).

## Project Renaissance MED-06 & MED-07 Dossiers (FRONTEND VERIFIED — BACKEND INTEGRATION PENDING)
- `docs/renaissance-med06/01_BASELINE_AND_WORKSPACE_VERIFICATION.md` .. `10_FINAL_EXECUTIVE_RELEASE_REPORT.md` & `HOSTED_REPAIR_AND_RELEASE_ASSURANCE.md` — MED-06 migration `0021`, CI historical harness repair, contact fail-closed hardening, verification evidence, and Antigravity hosted integration handoff
- `docs/renaissance-med07/01_FRONTEND_BASELINE_AND_GAP_REGISTER.md` .. `08_FINAL_FRONTEND_RELEASE_REPORT.md` — MED-07 UX funnel, service-specific guidance (`39` families), Client OS & Founder Console clarity, dual-theme contrast, and responsive browser QA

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
