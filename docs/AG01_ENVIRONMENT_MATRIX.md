# AG-01 Environment Matrix

| Variable | Browser Safe (`VITE_*`) | Local Dev | CI (`verify` / `db-integration`) | Vercel Preview (Staging) | Vercel Production |
|---|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Yes | Optional (Demo if unset) | Local API URL (Mode C) | Staging Supabase URL | Prod Supabase URL |
| `VITE_SUPABASE_ANON_KEY` | Yes | Optional | Local Anon Key | Staging Anon Key | Prod Anon Key |
| `VITE_DEMO_MODE` | Yes | `true` (dev) / `false` (prod test) | `false` (verify), `true` (Mode A/B) | `false` | `false` |
| `VITE_ENABLE_GOOGLE_OAUTH` | Yes | `false` | `false` | `false` | `false` |
| `VITE_ENABLE_PHONE_OTP` | Yes | `false` | `false` | `false` | `false` |
| `SUPABASE_URL` | **No** | Server/test only | Local API URL | Not in Vite bundle | Not in Vite bundle |
| `SUPABASE_SERVICE_ROLE_KEY` | **No (SECRET)** | Never in frontend | Disposable CI only | Edge/Server only | Edge/Server only |
| `DATABASE_URL` | **No (SECRET)** | Local Postgres only | Disposable CI only | Never in frontend | Never in frontend |
| `ALLOW_DESTRUCTIVE_TEST_DB` | **No** | `false` | Localhost only | `false` (forbidden) | `false` (forbidden) |
