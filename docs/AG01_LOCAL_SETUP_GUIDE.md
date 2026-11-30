# AG-01 Local Setup Guide (Windows 11 / PowerShell)

## Prerequisites
- **Installed:** Git (`2.55.0+`), Node.js (`v22.14.0+`), npm (`10.9.2+`), Vercel CLI (`68.0.0+`).
- **Optional for Local Supabase Stack:** Docker Desktop, Supabase CLI (`2.22.6+`), PostgreSQL `psql` client, Bun (`1.4.4+`).

## 1. Install Dependencies
```powershell
npm install --legacy-peer-deps
```
*(Do not delete `bun.lock`; `--legacy-peer-deps` avoids npm's optional `esbuild` peer mismatch with Vite 8 while preserving `package.json`.)*

## 2. Run Verification Suite
```powershell
npm run typecheck
npm test
npm run import:catalog -- --dry-run
$env:VITE_DEMO_MODE="false"; npm run build
npm run verify:assets
Remove-Item Env:VITE_DEMO_MODE -ErrorAction SilentlyContinue
```

## 3. Start & Stop Local App
- **Development server (port 3000):** `npm run dev` (stop with `Ctrl+C`).
- **Production-mode preview (port 4173):**
  ```powershell
  $env:VITE_DEMO_MODE="false"; npm run build
  npx vite preview --port 4173 --host 127.0.0.1
  ```
- **Local Supabase (once Docker + Supabase CLI are installed):**
  ```powershell
  supabase start
  supabase db reset --local
  supabase status
  # Stop:
  supabase stop
  ```
