# Known Limitations & Operational Risks (`MED-03`)

1. **Sandbox-Blocked Live Runtime Suites (`NOT_RUN` / `BLOCKED`):**
   - `npm run test:db:concurrency` and `npm run test:edge` require running Supabase PostgreSQL + Edge Functions containers and were not run inside the container.
   - `private/reference-docs/02_CATALOG_FRONTEND_REFERENCE_0c78ff78.json` is absent locally, so `import:catalog -- --dry-run` verified structural & commercial invariants against `PUBLIC_CATALOG`.
   - Remote GitHub push / PR creation / CI run cannot execute directly from an offline/ungitted container without remote repository access.
2. **Deterministic Concierge Boundaries:**
   - Because paid LLM inference is disabled (`$0` budget guard), open-ended multi-sentence queries without recognized canonical codes or Bangla/English domain synonyms escalate safely to `/quotes/new` and `/app/support` (`OUT_OF_CATALOG`).
3. **Commercial Hold:**
   - Production build (`VITE_DEMO_MODE=false`) intentionally shows auth as `NOT_CONFIGURED` until real `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` staging/production environment variables are provisioned.
