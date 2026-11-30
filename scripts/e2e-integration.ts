/**
 * MeticulouSaaS IT — Mode C Real Integration Browser E2E Verification Suite (C7)
 *
 * STRICT FAIL-CLOSED INTEGRATION GUARD:
 *  - Requires a live Supabase-backed build running with `VITE_DEMO_MODE=false`.
 *  - Requires `BASE_URL`, `E2E_CUSTOMER_EMAIL`, `E2E_CUSTOMER_PASSWORD`,
 *    `E2E_FOUNDER_EMAIL`, `E2E_FOUNDER_PASSWORD` (and `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`).
 *  - NEVER falls back to MockRepository or demo credentials.
 *  - If live backend staging credentials are absent, reports BLOCKED honestly and exits non-zero.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = (process.env.BASE_URL || '').replace(/\/$/, '');
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const CUSTOMER_EMAIL = process.env.E2E_CUSTOMER_EMAIL || '';
const CUSTOMER_PASSWORD = process.env.E2E_CUSTOMER_PASSWORD || '';
const FOUNDER_EMAIL = process.env.E2E_FOUNDER_EMAIL || '';
const FOUNDER_PASSWORD = process.env.E2E_FOUNDER_PASSWORD || '';
const ALLOW_BLOCKED = process.argv.includes('--allow-blocked');

if (!BASE_URL || !SUPABASE_URL || !CUSTOMER_EMAIL || !CUSTOMER_PASSWORD || !FOUNDER_EMAIL || !FOUNDER_PASSWORD) {
  console.error(
    '[BLOCKED] Mode C real integration E2E requires live staging/local Supabase env: BASE_URL, VITE_SUPABASE_URL, E2E_CUSTOMER_EMAIL, E2E_CUSTOMER_PASSWORD, E2E_FOUNDER_EMAIL, E2E_FOUNDER_PASSWORD (with VITE_DEMO_MODE=false). Refusing to fall back to MockRepository.',
  );
  process.exit(ALLOW_BLOCKED ? 0 : 2);
}

const SESSION = `msit-mode-c-${process.pid}`;
const ARTIFACT_DIR = path.resolve('.playwright-cli/mode-c');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function pw(...args: string[]): string {
  return execFileSync('playwright-cli', [`-s=${SESSION}`, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function evalJson<T>(expr: string): T {
  const raw = pw('eval', `JSON.stringify((() => { ${expr} })())`);
  const match = raw.match(/### Result\s*\n([\s\S]*?)(?:\n### |\s*$)/);
  const payload = match ? match[1].trim() : raw.trim();
  const parsedOnce = JSON.parse(payload);
  return typeof parsedOnce === 'string' ? (JSON.parse(parsedOnce) as T) : (parsedOnce as T);
}

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Mode C Integration Assertion Failed: ${msg}`);
}

function sleepSync(ms: number): void {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // wait
  }
}

function runModeC(): void {
  // 1. Open production-mode landing page and verify ZERO demo banners/controls exist
  pw('open', `${BASE_URL}/`);
  pw('resize', '1440', '900');
  sleepSync(800);

  const bootCheck = evalJson<{ hasBrand: boolean; hasDemoLeak: boolean; overflowPx: number }>(`
    const txt = document.body.innerText;
    return {
      hasBrand: txt.includes('MeticulouSaaS IT'),
      hasDemoLeak: txt.includes('CUSTOMER #1') || txt.includes('DEMO_NON_LEGAL_RECEIPT'),
      overflowPx: document.documentElement.scrollWidth - window.innerWidth,
    };
  `);
  assert(bootCheck.hasBrand, 'Brand missing on Mode C landing page');
  assert(!bootCheck.hasDemoLeak, 'Demo fixtures leaked into Mode C VITE_DEMO_MODE=false build');
  assert(bootCheck.overflowPx <= 1, `Horizontal overflow on Mode C home: ${bootCheck.overflowPx}px`);
  pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-home.png')}`);

  // 2. Authenticate real customer via /login form (no demo buttons!)
  pw('goto', `${BASE_URL}/login`);
  sleepSync(600);
  const loginFormCheck = evalJson<{ hasDemoBtn: boolean; hasEmailInput: boolean }>(`
    const txt = document.body.innerText;
    const emailInput = document.querySelector('input[type="email"]');
    return {
      hasDemoBtn: txt.includes('CUSTOMER #1') || txt.includes('FOUNDER_ADMIN'),
      hasEmailInput: Boolean(emailInput),
    };
  `);
  assert(!loginFormCheck.hasDemoBtn, 'Mode C /login must not render Demo quick-login buttons');
  assert(loginFormCheck.hasEmailInput, 'Mode C /login must render real email/password authentication form');

  // Fill and submit real customer credentials
  evalJson(`
    const emailEl = document.querySelector('input[type="email"]');
    const passEl = document.querySelector('input[type="password"]');
    const form = emailEl?.closest('form');
    const setVal = (el, val) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setVal(emailEl, ${JSON.stringify(CUSTOMER_EMAIL)});
    setVal(passEl, ${JSON.stringify(CUSTOMER_PASSWORD)});
    form?.requestSubmit();
    return true;
  `);
  sleepSync(1500);

  // 3. Verify customer lands in workspace and is blocked from /admin
  pw('goto', `${BASE_URL}/admin`);
  sleepSync(700);
  const adminBlocked = evalJson<{ blocked: boolean }>(`
    const txt = document.body.innerText;
    return { blocked: !txt.includes('Gross Verified Receipts') };
  `);
  assert(adminBlocked.blocked, 'Authenticated customer must be blocked from /admin in real Supabase mode');
  pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-customer-admin-blocked.png')}`);

  // 4. Verify real customer workspace routes load from Supabase without console errors
  for (const route of ['/app', '/app/orders', '/app/subscriptions', '/app/billing', '/app/support']) {
    pw('goto', `${BASE_URL}${route}`);
    sleepSync(700);
    const check = evalJson<{ overflowPx: number; len: number }>(`
      return {
        overflowPx: document.documentElement.scrollWidth - window.innerWidth,
        len: document.body.innerText.trim().length,
      };
    `);
    assert(check.len > 60 && check.overflowPx <= 1, `Mode C customer route ${route} failed layout/content check`);
  }

  // 5. Console error audit
  const consoleErrorsRaw = pw('console', 'error');
  const errorLines = consoleErrorsRaw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('###') && !l.includes('Total messages') && !l.includes('Returning 0'));
  assert(errorLines.length === 0, `Unexpected console errors in Mode C integration run:\n${errorLines.join('\n')}`);
  console.log('[PASS] Mode C real integration browser E2E checks passed.');
}

try {
  runModeC();
} catch (err) {
  console.error('[FAIL] Mode C integration E2E failed:', err);
  process.exitCode = 1;
} finally {
  try {
    pw('close');
  } catch {
    // ignore
  }
}
