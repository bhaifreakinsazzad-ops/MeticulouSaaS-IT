# Authentication & Guest Draft Continuity Specification (`MED-02`)

## 1. Repository Auth Lifecycle Hardening (`repository.ts`, `realRepository.ts`, `mockRepository.ts`)

| Operation | Signature / Behavior | Security & Continuity Guarantee |
|---|---|---|
| **Sign Up** | `register(email, password, displayName, redirectTo?)` | Structured email validation (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`), password length guard (`>= 8`), appends `emailRedirectTo` pointing to `${origin}/auth/callback?redirect=${encodeURIComponent(safePath)}` when a safe relative return path is supplied. |
| **Password Reset** | `requestPasswordReset(email)` | Explicitly targets `${window.location.origin}/auth/callback?type=recovery` so recovery links enter the dedicated callback exchange safely. |
| **Callback Exchange** | `exchangeAuthCallback(callbackUrl)` | Parses both URL search params and hash fragments (`error`, `error_description`), supports PKCE `code` exchange and recovery/session restoration, and returns bilingual localized error messages without unhandled exceptions. |

---

## 2. Redirect Sanitation & Auth Mode Parity (`AuthPages.tsx`, `validation.ts`)

- `sanitizeRedirectPath(rawRedirect, role)` enforces relative same-origin paths only, blocking `http://`, `https://`, `//`, backslash tricks, and privilege escalation (`/admin` forbidden for `CUSTOMER` role).
- Navigating between `/login?redirect=...` and `/register?redirect=...` preserves `customerReturnQuery` via bidirectional `AppLink` controls while **isolating `/reset`** (never loops `/reset` as a post-auth return path).
- When a valid non-default return path (e.g. `/quotes/new?service=W03&solution=K01` or `/checkout`) is present on `/login` or `/register`, `AuthPages.tsx` displays the **`data-testid="auth-return-continuity"`** notice informing the customer in `bn`/`en` that their quote draft or cart stays preserved across sign-in or email verification.

---

## 3. Guest Quote Draft Preservation (`QuoteNewPage.tsx`)

### Root Cause Resolved
Previously, mounting `/quotes/new` as a signed-in user unconditionally cleared `GUEST_QUOTE_DRAFT_KEY`, risking accidental loss if a session refreshed or switched before final restoration completed.

### Corrected Draft Lifecycle
1. **Guest Session:** Typing brief notes stores JSON draft under `sessionStorage['msit_guest_quote_draft_v1']` with a `30-minute` TTL.
2. **Sign-In Transition:** Clicking the in-page Sign In CTA routes to `/login?redirect=%2Fquotes%2Fnew...` without discarding `GUEST_QUOTE_DRAFT_KEY`.
3. **Post-Auth Return:** Returning to `/quotes/new` restores matching template/brief inputs cleanly (`DEMO_VERIFIED` via Playwright).
4. **Clear Boundary:** `GUEST_QUOTE_DRAFT_KEY` is deleted **only** upon successful `submitQuoteRequest(...)` OR explicit click on the **"Clear draft"** button.
