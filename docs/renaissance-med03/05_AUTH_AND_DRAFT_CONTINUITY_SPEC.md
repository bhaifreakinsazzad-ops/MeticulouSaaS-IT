# Auth & Draft Continuity Specification (`MED-03`)

## 1. Storage Schema v2 (`QuoteNewPage.tsx`)
- **Key:** `GUEST_QUOTE_DRAFT_KEY = 'msit_guest_quote_draft_v2'` (cleanly purges legacy `v1` keys on hydration).
- **TTL:** Mandatory finite `updatedAt` epoch timestamp checked against `GUEST_DRAFT_TTL_MS = 30 * 60 * 1000` (30 minutes). Expired or malformed records are discarded fail-closed.
- **Tenant Isolation:** `ownerId` tracked against authenticated session (`guest` when unauthenticated; rejected if a different authenticated user signs in on the same browser).

## 2. Context Conflict Handling
- Each draft computes a canonical `contextSignature` via `buildContextSignature(trustedContext)` from `src/domain/commercialContext.ts`.
- When an authenticated customer returns to `/quotes/new` with a different canonical URL context (e.g., opened `T01` quote link while holding an unsent `W03` draft), `QuoteNewPage.tsx` renders an explicit conflict prompt (`data-testid="quote-draft-conflict"`) offering **"Keep current context"** or **"Restore saved draft"** instead of silently clobbering user input or corrupting canonical context.

## 3. Redirect Integrity
- `sanitizeRedirectPath` in `src/domain/validation.ts` preserves safe internal `?query` parameters across `/login` and `/register` while rejecting protocol-relative or open-redirect payloads.
