# Execution board and acceptance gates
All tasks initially NOT_STARTED. Estimate after repository/tooling inspection, not a promised delivery date. Work in one shared repository; architecture interfaces locked before parallel implementation. Each package is independently reviewed; do not ask a coding agent to build everything at once.

| Task | Responsible agent | Depends on | Deliverable | Acceptance IDs |
|---|---|---|---|---|
| T00 | Product Architect + CIO | Sources | Source audit, approved MVP boundary, ADRs, route and data contracts, initial repo/hosting feasibility | AC01, AC02 |
| T01 | UI/UX Design | T00 | Tokens, components, all MVP screens/states, mobile flows, motion storyboard | AC03, AC04 |
| T02 | Creative Design | T01 | Approved original asset usage, hero supporting artwork, one audience campaign, asset manifest | AC03, AC05 |
| T03 | Backend Coding | T00 | Migrations, auth, tenant policy, storage, server boundaries and dev fixtures | AC06, AC07 |
| T04 | Commerce | T03 | Staged import, canonical IDs, pricing rules, checkout snapshots, manual verification | AC08–AC12 |
| T05 | Frontend Coding | T01,T03,T04 contracts | Public shell, dynamic catalog and detail, search, preview, cart, checkout | AC03,AC04,AC08–AC11 |
| T06 | Frontend + Backend | T03,T04,T05 | Customer profile/assets/products, orders/files, feedback, subscription & in-app updates | AC07,AC12–AC15 |
| T07 | Admin System | T03,T04,T06 contracts | Founder console, review queues, publish toggles, status, payment/delivery/renewal actions | AC06,AC10–AC15 |
| T08 | PWA & Performance | T05,T06,T07 | Manifest, safe caching, responsive and low-device fallbacks | AC04,AC16,AC17 |
| T09 | QA & Security | T03–T08 | Actual regression and adversarial tests, defect log, evidence | AC01–AC18 |
| T10 | Deployment | T09 | Staging, provider terms, backup/rollback rehearsal, release checklist | AC18,AC19 |
| T11 | AI Integration | Later founder approval | Provider adapter/BYOK design, no active endpoints until approved | AC20 |

## Acceptance tests (target behavior; none are claimed passed by this planning package)
| ID | Required test and evidence |
|---|---|
| AC01 | Decision register 40 distinct IDs; trace each to feature or explicitly deferred scope. Sources reviewed; missing canonical catalog marked BLOCKED. No full platform in MVP. |
| AC02 | One repo, route map, versioned API/schema contracts, documented chosen commercial-free infrastructure and limits; secrets outside repo. No new spend. |
| AC03 | Original logo hash matches source; full square and clear space; exact canonical text; colors/typography, no misleading claims; review screenshots at 360/390/768/1440 widths, both locales. |
| AC04 | Keyboard navigation, focus, contrast, reduced motion, loading/error/empty states; CTA works without WebGL or motion. No scroll hijack or clipped Bangla. |
| AC05 | One approved audience and offer per creative; no unsupported prices/discounts/results or third-party partnership claim; link to actual ready destination. |
| AC06 | Anonymous and customer requests to admin routes/APIs denied. Admin privilege cannot be gained through profile/metadata edits; MFA verified for privileged operation. |
| AC07 | Two test accounts: cross-customer business/order/payment/file reads and writes denied in direct API/database tests; signed downloads scoped, expired links fail. |
| AC08 | Import exactly 67 core rates / 39 parents, 54 add-ons, 14 solutions, 10 plan tiers / 9 parents, 145 distinct IDs; unknown links rejected; draft not publicly orderable. |
| AC09 | Unit tests: fixed/unit/approved hourly, included qty, discount bounds, from/quote/pass-through blocked at instant checkout, tax/external cost separate; incompatible add-on rejected; K01 vs W03-LAUNCHSITE not double charged. |
| AC10 | Price changed after cart: server detects stale snapshot and requires acceptance; old accepted order unchanged; client tampering with total or role rejected. |
| AC11 | Guest browse/search/preview/cart, login then checkout; manual method from approved config only. No payment success before verification, no fake integration. |
| AC12 | Wrong/duplicate reference and amount mismatch routed to review; simultaneous admin verification creates one receipt/event, no double entitlement. Partial/rejected/refund paths reconcile; actual admin ledger verification required. |
| AC13 | Only valid transitions; admin publishes private delivery; customer sees actual timeline, download and review/revision; no unauthorized status edits or file access. |
| AC14 | Verified plan payment manually activates once; renewal dates and allowances correct; expired plan not active; no automatic charge, no free extra usage. |
| AC15 | One in-app notice per event; only owner sees/read marks; account/dashboard displays actual records; zero/empty and unpaid revenue distinguished. |
| AC16 | Manifest, HTTPS and service worker install/update tests; offline shell only; checkout disabled offline; logout clears scoped cache; no cached private API or signed link. |
| AC17 | Measured build and lab reports; target LCP/INP/CLS defined in blueprint, no claimed field results without field data; test low-end fallback, 3D disabled, no blocking CTA. |
| AC18 | Lint/typecheck/build, pricing unit tests, integration and E2E evidence; no unresolved release-critical defects; no leaked keys, unsafe uploads or cross-account access. |
| AC19 | Founder approval, payment/account eligibility, logo rights, legal/contact and policy, activated rate/offer readiness, commercial hosting terms, backup restore and rollback verified; public deployment only with explicit go-live. |
| AC20 | Deferred AI tests: provider terms, model access, consent, encrypted keys, budget limits, revocation, no public shared key, server-side access, prompt injection boundaries; fail closed if not configured. |

Severity: S0 exposed secrets/tenant breach/double payment or irreversible loss; S1 blocked order/payment/delivery or material mispricing; S2 significant UX/accessibility issues; S3 polish. S0/S1 must be resolved before release, S2 evaluated for accessibility/business impact, only founder can accept documented noncritical residual risk. QA cannot be waived for security/financial correctness. Release evidence is reproducible, not self-certified.
