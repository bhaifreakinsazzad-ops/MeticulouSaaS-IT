# Founder operational UAT — 20-step guided session

Status: prepared, not performed. Use only protected hosted staging with a disposable/separate backend and synthetic identities, money, files and receiver configuration. Never run this session against production.

Before the founder joins, engineering verifies access protection, exact origins, fixtures, cleanup, private Storage, a synthetic customer, a separate founder with TOTP, and zero production financial data.

| # | Founder operation | Expected evidence | Result / notes |
|---|---|---|---|
| 01 | Open protected staging | Access challenge succeeds; unauthorised visitor denied | NOT RUN |
| 02 | Sign in and verify TOTP | AAL1 admin denied; current TOTP reaches AAL2 | NOT RUN |
| 03 | Review premium homepage | Brand, EN/BN, theme, motion/reduced-motion and CTA hierarchy accepted | NOT RUN |
| 04 | Inspect discovery and service configuration | Scope accurate; unapproved inventory is not purchasable | NOT RUN |
| 05 | Inspect customer checkout | Cart persists through sign-in; consent and integer poisha totals correct | NOT RUN |
| 06 | Review synthetic customer order | Ownership, items, totals and state correct | NOT RUN |
| 07 | Review private payment proof | Short-lived proof opens for founder AAL2; key not exposed | NOT RUN |
| 08 | Verify synthetic payment | Confirmation required; duplicate verification blocked | NOT RUN |
| 09 | Confirm receipt and ledger | Exactly one receipt; gross/refund/net reconcile | NOT RUN |
| 10 | Begin project fulfillment | Valid state transition only | NOT RUN |
| 11 | Upload synthetic deliverable | Private file accepted with safe type/size | NOT RUN |
| 12 | Complete delivery QA | Every required QA check explicit | NOT RUN |
| 13 | Publish delivery | Version 1 available through signed URL | NOT RUN |
| 14 | Review customer download | Owner downloads; unrelated customer denied | NOT RUN |
| 15 | Process revision | Bounded request; v2 supersedes v1; customer approves | NOT RUN |
| 16 | Manage subscription activation | Paid cycle activates with fixed 30-day disclosure | NOT RUN |
| 17 | Review separate paid renewal | Separate order/payment creates cycle 2 and +30 days | NOT RUN |
| 18 | Review quote and support | Versioned quote consent and two-way reply work | NOT RUN |
| 19 | Review prices, receivers and policy | Disabled state remains; no private values leak | NOT RUN |
| 20 | Review mobile/PWA experience | Physical Android/iOS, install/update/offline truth accepted | NOT RUN |

Exit criteria: record pass/fail and notes for all 20 steps; capture environment, SHA and evidence; clean synthetic data; return failures to the feature branch. Completion does not authorize production or commercial activation.
