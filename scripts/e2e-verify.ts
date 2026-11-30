/**
 * Real Browser E2E, Responsive Layout, Bilingual/Theme, and Commercial Flow Verification
 * Uses pre-installed `playwright-cli` (does not add Playwright to package.json).
 *
 * Usage:
 *   BASE_URL=http://localhost:3000 npm run test:e2e
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const SESSION = `msit-e2e-${process.pid}`;
const ARTIFACT_DIR = path.resolve('.playwright-cli');

fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function pw(...args: string[]): string {
  return execFileSync('playwright-cli', [`-s=${SESSION}`, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function evalJson<T>(expr: string): T {
  const raw = pw('eval', `JSON.stringify((() => { ${expr} })())`);
  // playwright-cli eval output format: "### Result\n\"...\"\n### Ran Playwright code..."
  const match = raw.match(/### Result\s*\n([\s\S]*?)(?:\n### |\s*$)/);
  const payload = match ? match[1].trim() : raw.trim();
  const parsedOnce = JSON.parse(payload);
  return typeof parsedOnce === 'string' ? (JSON.parse(parsedOnce) as T) : (parsedOnce as T);
}

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    throw new Error(`E2E Assertion Failed: ${msg}`);
  }
}

function sleepSync(ms: number): void {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // brief synchronous wait for SPA render transitions
  }
}

interface CheckResult {
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

const results: CheckResult[] = [];

function record(name: string, details: string): void {
  results.push({ name, status: 'PASS', details });
  console.log(`[PASS] ${name}: ${details}`);
}

function runSuite(): void {
  // 1. Open landing page at 1440x900
  pw('open', `${BASE_URL}/`);
  pw('resize', '1440', '900');
  sleepSync(800);

  // Check brand presence, emblem loaded, manifest link, zero overflow
  const homeCheck = evalJson<{
    title: string;
    hasBrand: boolean;
    emblemLoaded: boolean;
    overflowPx: number;
    hasManifestOrIcon: boolean;
    isDemoMode: boolean;
    lang: string;
  }>(`
    const imgs = Array.from(document.querySelectorAll('img'));
    const emblem = imgs.find((i) => i.src.includes('MeticulousSaaS__Infinity_Globe_Emblem'));
    const iconLink = document.querySelector('link[rel="apple-touch-icon"], link[rel="manifest"], link[rel="icon"]');
    return {
      title: document.title,
      hasBrand: document.body.innerText.includes('MeticulouSaaS IT'),
      emblemLoaded: Boolean(emblem && emblem.complete && emblem.naturalWidth > 0),
      overflowPx: document.documentElement.scrollWidth - window.innerWidth,
      hasManifestOrIcon: Boolean(iconLink),
      isDemoMode: document.body.innerText.includes('ডেমো') || document.body.innerText.includes('Demo'),
      lang: document.documentElement.lang,
    };
  `);

  assert(homeCheck.hasBrand, 'Brand name MeticulouSaaS IT must render on home page');
  assert(homeCheck.emblemLoaded, 'Official emblem image must load with naturalWidth > 0');
  assert(homeCheck.overflowPx <= 1, `Desktop 1440x900 horizontal overflow detected: ${homeCheck.overflowPx}px`);
  assert(homeCheck.hasManifestOrIcon, 'PWA icon/manifest link missing');
  pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'e2e-home-desktop.png')}`);
  record('Home Desktop (1440x900)', `title="${homeCheck.title}", emblemLoaded=${homeCheck.emblemLoaded}, overflow=${homeCheck.overflowPx}px`);

  // 1b. Lab Performance & Accessibility Audit (real Chromium Paint & Navigation Timing + landmarks)
  const perfA11y = evalJson<{
    fcpMs: number | null;
    domContentLoadedMs: number | null;
    loadMs: number | null;
    hasMainLandmark: boolean;
    hasNavLandmark: boolean;
    hasH1: boolean;
    missingImgAltCount: number;
    focusableCount: number;
  }>(`
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    const imgs = Array.from(document.querySelectorAll('img'));
    const missingAlt = imgs.filter((i) => !i.hasAttribute('alt')).length;
    const focusables = document.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])').length;
    return {
      fcpMs: fcp ? Math.round(fcp.startTime) : null,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      loadMs: nav ? Math.round(nav.loadEventEnd) : null,
      hasMainLandmark: Boolean(document.querySelector('main#main-content')),
      hasNavLandmark: Boolean(document.querySelector('nav')),
      hasH1: Boolean(document.querySelector('h1')),
      missingImgAltCount: missingAlt,
      focusableCount: focusables,
    };
  `);
  assert(perfA11y.hasMainLandmark, 'Missing <main id="main-content"> accessibility landmark');
  assert(perfA11y.hasNavLandmark, 'Missing <nav> accessibility landmark');
  assert(perfA11y.hasH1, 'Missing primary <h1> heading on landing page');
  assert(perfA11y.missingImgAltCount === 0, `Found ${perfA11y.missingImgAltCount} image(s) missing alt attribute`);
  assert(perfA11y.focusableCount >= 5, 'Landing page must expose keyboard-focusable controls');
  record(
    'Lab Perf & A11y Audit',
    `FCP=${perfA11y.fcpMs ?? 'n/a'}ms, DCL=${perfA11y.domContentLoadedMs ?? 'n/a'}ms, Load=${perfA11y.loadMs ?? 'n/a'}ms, missingAlt=${perfA11y.missingImgAltCount}, focusables=${perfA11y.focusableCount}`,
  );

  // 2. Bilingual toggle (EN <-> BN) and Theme toggle (Dark <-> Light)
  evalJson(`
    const buttons = Array.from(document.querySelectorAll('button'));
    const enBtn = buttons.find((b) => b.textContent?.trim() === 'EN');
    if (!enBtn) throw new Error('EN toggle button not found');
    enBtn.click();
    return true;
  `);
  sleepSync(300);
  const enCheck = evalJson<{ enActive: boolean; wasDark: boolean }>(`
    const buttons = Array.from(document.querySelectorAll('button'));
    const enBtn = buttons.find((b) => b.textContent?.trim() === 'EN');
    return {
      enActive: enBtn?.getAttribute('aria-pressed') === 'true' && document.body.innerText.includes('Services'),
      wasDark: document.documentElement.classList.contains('dark'),
    };
  `);
  assert(enCheck.enActive, 'EN bilingual toggle did not activate after React commit');

  evalJson(`
    const buttons = Array.from(document.querySelectorAll('button'));
    const themeBtn = buttons.find((b) => {
      const lbl = (b.getAttribute('aria-label') || '').toLowerCase();
      return lbl.includes('light') || lbl.includes('dark') || lbl.includes('থিম') || lbl.includes('লাইট') || lbl.includes('ডার্ক');
    });
    if (!themeBtn) throw new Error('Theme toggle button not found');
    themeBtn.click();
    return true;
  `);
  sleepSync(300);
  const afterToggle = evalJson<{ isDark: boolean }>(`return { isDark: document.documentElement.classList.contains('dark') };`);
  assert(afterToggle.isDark !== enCheck.wasDark, 'Dark/Light theme toggle did not change html.dark class');

  // Restore original theme
  evalJson(`
    const buttons = Array.from(document.querySelectorAll('button'));
    const themeBtn = buttons.find((b) => {
      const lbl = (b.getAttribute('aria-label') || '').toLowerCase();
      return lbl.includes('light') || lbl.includes('dark') || lbl.includes('থিম') || lbl.includes('লাইট') || lbl.includes('ডার্ক');
    });
    if (themeBtn) themeBtn.click();
    return true;
  `);
  sleepSync(250);
  const restored = evalJson<{ isDark: boolean }>(`return { isDark: document.documentElement.classList.contains('dark') };`);
  assert(restored.isDark === enCheck.wasDark, 'Theme did not restore cleanly');
  record('Bilingual & Theme Toggles', 'EN switch and Dark/Light theme toggle verified');

  // 3. Responsive viewport matrix (360x800, 390x844, 768x1024)
  const viewports: Array<[number, number, string]> = [
    [360, 800, 'mobile-360'],
    [390, 844, 'mobile-390'],
    [768, 1024, 'tablet-768'],
  ];
  for (const [w, h, tag] of viewports) {
    pw('resize', String(w), String(h));
    sleepSync(300);
    const vp = evalJson<{ overflowPx: number; innerWidth: number }>(`
      return {
        overflowPx: document.documentElement.scrollWidth - window.innerWidth,
        innerWidth: window.innerWidth,
      };
    `);
    assert(vp.overflowPx <= 1, `Horizontal overflow at ${w}x${h}: ${vp.overflowPx}px`);
    if (w === 390) {
      pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, `e2e-home-${tag}.png`)}`);
    }
    record(`Responsive ${w}x${h}`, `overflow=${vp.overflowPx}px`);
  }

  // Restore desktop viewport
  pw('resize', '1440', '900');
  sleepSync(200);

  // 4. Public marketplace routes
  const publicRoutes: Array<[string, string]> = [
    ['/services', 'Services Directory'],
    ['/services/w03-e-commerce-digital-storefront', 'W03 Service Detail'],
    ['/solutions', 'Signature Solutions'],
    ['/plans', 'Managed Plans'],
    ['/search', 'Global Search'],
  ];
  for (const [route, label] of publicRoutes) {
    pw('goto', `${BASE_URL}${route}`);
    sleepSync(500);
    const check = evalJson<{ textLen: number; overflowPx: number; pathname: string }>(`
      return {
        textLen: document.body.innerText.trim().length,
        overflowPx: document.documentElement.scrollWidth - window.innerWidth,
        pathname: window.location.pathname,
      };
    `);
    assert(check.textLen > 120, `${label} rendered unexpectedly sparse content (${check.textLen} chars)`);
    assert(check.overflowPx <= 1, `${label} horizontal overflow: ${check.overflowPx}px`);
    record(`Public Route ${route}`, `textLen=${check.textLen}, overflow=${check.overflowPx}px`);
  }
  pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'e2e-services-detail.png')}`);

  // 5. Auth & Interactive Commerce / Founder Journey
  pw('goto', `${BASE_URL}/login`);
  sleepSync(500);
  const loginState = evalJson<{ hasDemoSelector: boolean; hasFailClosedNotice: boolean }>(`
    const txt = document.body.innerText;
    return {
      hasDemoSelector: txt.includes('CUSTOMER #1') && txt.includes('FOUNDER_ADMIN'),
      hasFailClosedNotice: txt.includes('NOT_CONFIGURED') || txt.includes('not configured'),
    };
  `);

  if (loginState.hasDemoSelector) {
    // Sign in as Demo Customer #1
    evalJson(`
      const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('CUSTOMER #1'));
      if (!btn) throw new Error('Customer #1 button missing');
      btn.click();
      return true;
    `);
    sleepSync(700);

    // Verify Customer is blocked from /admin
    pw('goto', `${BASE_URL}/admin`);
    sleepSync(500);
    const adminBlocked = evalJson<{ blocked: boolean; text: string }>(`
      const txt = document.body.innerText;
      const blocked = !txt.includes('Gross Verified Receipts') && (txt.includes('403') || txt.includes('FORBIDDEN') || txt.includes('Founder') || window.location.pathname !== '/admin');
      return { blocked, text: txt.slice(0, 160) };
    `);
    assert(adminBlocked.blocked, `Customer accessed /admin unexpectedly: ${adminBlocked.text}`);
    record('RBAC Customer -> /admin Block', 'Customer blocked from Founder Admin console');

    // Visit Customer Workspace pages
    for (const r of ['/app/orders', '/app/subscriptions', '/app/support']) {
      pw('goto', `${BASE_URL}${r}`);
      sleepSync(450);
      const ws = evalJson<{ overflowPx: number; len: number }>(`
        return {
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          len: document.body.innerText.trim().length,
        };
      `);
      assert(ws.len > 100 && ws.overflowPx <= 1, `Workspace route ${r} failed layout/content check`);
    }
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'e2e-customer-workspace.png')}`);
    record('Customer Workspace Routes', '/app/orders, /app/subscriptions, /app/support verified');

    // Switch to Founder Admin via /login
    pw('goto', `${BASE_URL}/login`);
    sleepSync(400);
    evalJson(`
      const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('FOUNDER_ADMIN'));
      if (!btn) throw new Error('FOUNDER_ADMIN button missing');
      btn.click();
      return true;
    `);
    sleepSync(700);

    // Verify Founder Overview shows Gross/Refunded/Net metrics cleanly
    const adminDash = evalJson<{ hasMetrics: boolean; overflowPx: number }>(`
      const txt = document.body.innerText;
      return {
        hasMetrics: (txt.includes('Gross Verified Receipts') || txt.includes('মোট যাচাইকৃত রসিদ')) && (txt.includes('Net Verified Receipts') || txt.includes('নিট যাচাইকৃত রসিদ')),
        overflowPx: document.documentElement.scrollWidth - window.innerWidth,
      };
    `);
    assert(adminDash.hasMetrics, 'Founder Admin Dashboard missing gross/net verified receipt metrics');
    assert(adminDash.overflowPx <= 1, `Admin Dashboard overflow: ${adminDash.overflowPx}px`);
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'e2e-admin-dashboard.png')}`);
    record('Founder Admin Dashboard', 'Gross/Refunded/Net receipt metrics rendered cleanly');

    // Verify Founder Admin operational pages
    for (const r of ['/admin/payments', '/admin/deliveries', '/admin/prices', '/admin/settings']) {
      pw('goto', `${BASE_URL}${r}`);
      sleepSync(450);
      const pg = evalJson<{ overflowPx: number; len: number }>(`
        return {
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          len: document.body.innerText.trim().length,
        };
      `);
      assert(pg.len > 100 && pg.overflowPx <= 1, `Admin route ${r} failed layout/content check (overflow=${pg.overflowPx})`);
    }
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'e2e-admin-settings.png')}`);
    record('Founder Admin Operations', '/admin/payments, /admin/deliveries, /admin/prices, /admin/settings verified');
  } else {
    assert(loginState.hasFailClosedNotice, 'Non-demo mode /login must display fail-closed NOT_CONFIGURED notice when Supabase env is unset');
    record('Fail-Closed Production Auth', 'Production mode /login correctly fails closed without Supabase credentials');
  }

  // 6. Console Error Audit (filter out expected Vite HMR websocket noise if running against dev server)
  const consoleErrorsRaw = pw('console', 'error');
  const errorLines = consoleErrorsRaw
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length > 0 &&
        !l.startsWith('###') &&
        !l.includes('WebSocket') &&
        !l.includes('ws://') &&
        !l.includes('wss://') &&
        !l.includes('Total messages') &&
        !l.includes('Returning 0'),
    );
  assert(errorLines.length === 0, `Unexpected browser console errors detected:\n${errorLines.join('\n')}`);
  record('Browser Console Audit', '0 unexpected console/page errors');
}

try {
  runSuite();
  console.log(`\n[PASS] Browser E2E suite completed: ${results.length}/${results.length} checks passed.`);
} catch (err) {
  console.error('\n[FAIL] Browser E2E suite failed:', err);
  process.exitCode = 1;
} finally {
  try {
    pw('close');
  } catch {
    // ignore close error if session already closed
  }
}
