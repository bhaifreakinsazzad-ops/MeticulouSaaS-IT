# AG-01 Vercel Deployment Guide

## 1. Commercial Hosting Eligibility Finding
- Linked project `meticulousaas` (`prj_9dv3qvjUtCoG1Azpaq1yTO43Luz0`) currently belongs to team **`w9h-engineering`** (`hobby` plan).
- **Vercel Hobby is restricted to non-commercial use.** Because MeticulouSaaS IT is a commercial SaaS/agency platform, the founder must either:
  1. Move/link the project to the existing **`db-x-codex` (`pro`)** team (recommended), OR
  2. Upgrade `w9h-engineering` to Pro, OR
  3. Deploy to a commercially eligible zero-cost host (e.g., Cloudflare Pages) if approved by founder.

## 2. `vercel.json` Configuration
Root `vercel.json` configures:
- Framework: `vite`, Output Directory: `dist`
- SPA deep-link rewrites to `/index.html` excluding `/assets/*`, `/brand/*`, `/icons/*`, `/sw.js`, `/workbox-*.js`, `/manifest.webmanifest`, and static file extensions
- Immutable caching for `/assets/*` and `no-cache, no-store, must-revalidate` for `/sw.js` and `/index.html`
- Security headers: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`, `Strict-Transport-Security`

## 3. Required Vercel Environment Variables (Preview & Production)
Add these in Vercel Project Settings (do **not** expose `SUPABASE_SERVICE_ROLE_KEY` in `VITE_*` variables):
- `VITE_SUPABASE_URL` = `https://<project-ref>.supabase.co`
- `VITE_SUPABASE_ANON_KEY` = `<supabase-anon-key>`
- `VITE_DEMO_MODE` = `false`
- `VITE_ENABLE_GOOGLE_OAUTH` = `false`
- `VITE_ENABLE_PHONE_OTP` = `false`

*(Note: Currently Vercel has `VITE_PUBLIC_SUPABASE_URL` and `VITE_PUBLIC_SUPABASE_ANON_KEY`; add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_DEMO_MODE=false` so `src/data/supabaseClient.ts` connects in Preview/Production.)*
