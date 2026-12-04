# Self-service client onboarding & service commerce — implementation blueprint

Status: candidate only; commercial HOLD remains in force. 4 December 2026.
Baseline: main tree inspected at 789bfde4d73f01fdf33aeaebe180300666abafd6 (tree SHA, not a commit SHA). AGENTS.md is authoritative for implementation invariants. This document proposes work; it does not authorize commercial activation.

## Product objective
A Bangladesh-first, bilingual digital business marketplace and private client workspace. Prospects can discover, compare, configure, prepare an order/quote, register, submit requirements and payment proof, and manage delivery without needing a sales representative. Manual scope approval, payment reconciliation and fulfillment remain necessary; do not describe them as automated.

## Findings from source review
- Existing React/Vite/PWA, Supabase, public catalog, Solution Finder, service configurator, quote/cart/checkout, customer workspace and founder AAL2 operations should be reused, not replaced.
- Canonical IDs are T/A/W/S/B/D/G; legacy C/M in discovery incorrectly steer marketing/documentation to strategy. Candidate fixes mapping with objective-specific regression tests.
- Checkout requires authentication. Login/register links formerly dropped the return path. Candidate exposes direct signup and cart return and preserves sanitized customer destination when switching forms.
- Quote draft uses sessionStorage and a 30-minute TTL; email confirmation is redirected to /auth/callback by realRepository.register, with no supplied journey redirect. Treat verified auth callback, expired drafts, tab/device change, and offline recovery as explicit remaining acceptance cases. Do not promise continuity across devices.
- Workspace overview has counts and recent orders; introduce a derived next-action checklist, not fake completion percentages.
- Release readiness records commercial HOLD, disabled payment receivers, no active/public prices, commercial hosting issue, staging/UAT and recovery gates. Historical handovers are not live operational verification.

## UX architecture
Homepage: clear value proposition, primary Find my solution CTA, secondary Browse all services, honest availability, official emblem unchanged. Bilingual mobile-first; use existing design tokens and respect reduced motion. Avoid ornamental motion that blocks interaction.
Discovery: task-based objectives, engagement, complexity, concise recommendation rationale, scope limits and alternatives. Add budget/time/preferences only if approved and useful; deterministic rules first.
Marketplace: 7 departments, 39 families, 67 core variants, 54 add-ons, 14 signature solutions, 10 managed tiers. Existing canonical IDs remain immutable. Compare deliverables, exclusions, revision allowances, dependencies and pricing model. Never display draft price or imply availability. X01 product licensing is gated separately.
Configuration: select rate and quantity, compatible add-ons only, overlap detection and explain included items, separate one-time/monthly/third-party costs; use existing server-authoritative pricing and price versions. Do not invent dates or estimates.
Quote: collect only objective, scope, deliverables, budget if voluntary, deadline preference, and assets only when needed. Preserve draft continuity within approved privacy limits, allow review/edit, distinguish request from approved quote. No payment until approved terms.
Checkout: guest discovery first; verified customer account before transactional mutation per existing security model. Explicit signup/sign-in choice, return path, order review, approved policy version and total, idempotency, stale price resolution. Only enabled founder-approved rails. Never accept payment proofs as payment confirmation.
Workspace: show next required action, business profile, brief, private assets, order status and delivery/revision history, support, invoices and subscriptions. Avoid re-requesting profile data. Separate order-created, payment-submitted, verified, and work-started states.
Founder: one priority queue (quote, payment, missing brief, revision, delivery, renewal), audit logs, explicit approval and price publication; retain AAL2.
AI concierge: later opt-in, read-only published catalog grounding with service codes and sources, no invented prices, no arbitrary tool execution, no private client data in public context, explicit human escalation; no API spend or autonomous actions without authorization.

## Delivery sequence / acceptance gates
P0 (candidate): fix canonical finder routes and checkout/auth mode return; regression tests; preserve original asset hash and security rules.
P1 (next): real browser walkthrough for seven objectives and both commerce paths; mobile 360px, keyboard, screen reader and reduced motion; guest quote/cart continuity across email confirmation; expired draft recovery; ensure no private payloads in browser logs. Add real user journey tests, not only source-string assertions.
P2: service details and comparison audit; founder-approved bilingual copy, deliverables and exclusions; catalog reconciliation against official master catalog and commercial worksheet. Do not copy printed prices into public source without explicit approval.
P3: workspace next-action and fulfillment handoff; service-specific brief templates, scoped private uploads, operational queues and notifications, retry and audit trail.
P4: measurement and launch: consent-aware events (discovery_started, recommendation_viewed, service_viewed, configuration_started, quote_started/submitted, checkout_started, account_verified, order_created, proof_submitted, payment_verified, onboarding_ready). No free-text, emails, payment references or file URLs in analytics. Define denominators and deduplicate by flow/order identifiers. Target p75 LCP <=2.5s, INP <=200ms, CLS <=0.1; WCAG 2.2 AA as target, not claimed certification.
P5: optional AI concierge and provider integrations after approved security/cost assessment; evaluate answer accuracy, scope/price hallucination, escalation, prompt injection, rate limits and data separation.

## Production prerequisites (all mandatory)
- Mandatory verify, db-integration and browser-e2e CI green on exact candidate; inspect evidence. No claim that candidate passed until verified.
- Commercially eligible hosting and separate protected staging, real Auth email/MFA, provider redirect and CORS verification, migrations parity, encrypted backup and tested restore including Auth/private Storage.
- Founder UAT, approved service availability and rates, receiver ownership and payment settings, billing interval, policy version, legal/privacy review, explicit HOLD lift.
- Pilot first: a founder-selected small subset of services, possibly LaunchSite. No assumptions of current availability or permission. No auto activation, live payment rails, migrations or deployment in this branch.
- Monitor quote completion, checkout progression, payment verification latency, onboarding-ready rate, support intervention and refund/revision rates. Establish baselines before setting conversion lift targets.

## Research references
- Baymard Institute, Guest Checkout: https://baymard.com/research-articles/make-guest-checkout-prominent
- Baymard, Delayed Account Creation: https://baymard.com/research-articles/delayed-account-creation
- Baymard, Minimize Form Fields: https://baymard.com/research-articles/checkout-flow-average-form-fields
- web.dev, Web Vitals: https://web.dev/articles/vitals
- OWASP Authorization Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
External UX research is directional; not MeticulouSaaS customer evidence. Existing manual checkout verification and founder governance take precedence.
