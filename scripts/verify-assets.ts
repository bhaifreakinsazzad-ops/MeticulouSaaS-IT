import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const EXPECTED_LOGO_SHA256 = '865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862';
const LOGO_PATH = path.resolve('public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png');

const FORBIDDEN_EXTENSIONS_IN_PUBLIC_OR_DIST = ['.md', '.pdf', '.xlsx', '.csv', '.sql', '.map'];
const FORBIDDEN_FILENAMES = [
  '00_START_HERE',
  '01_GEMINI_',
  '01_Master_Development_Blueprint',
  '02_ACCEPTANCE_GATE',
  '02_CATALOG_FRONTEND_REFERENCE',
  '02_Decision_Register',
  '03_Agent_Master_Contract',
  '03_CIO_SOURCE_REVIEW',
  '04_Execution_and_QA',
  'MeticulouSaaS_IT_Official_Master_Brand_Book',
];

const FORBIDDEN_STATIC_PATTERNS = [
  /SERVICE_ROLE_KEY/i,
  /VITE_SUPABASE_SERVICE_ROLE_KEY/i,
  /VITE_SUPABASE_JWT_SECRET/i,
  /VITE_SUPABASE_SECRET_KEY/i,
  /SUPABASE_JWT_SECRET/i,
  /\bsb_secret_[A-Za-z0-9_-]{10,}/,
  /(?:^|[^\d.])(?:\+?88)?01[3-9]\d{8}(?!\d)/,
];

const JWT_RE = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;

function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
  try {
    const parts = jwt.split('.');
    if (parts.length < 2) return null;
    const norm = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = norm.padEnd(norm.length + ((4 - (norm.length % 4)) % 4), '=');
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function scanBundleContent(
  content: string,
  rel: string,
  opts: { demoMode: boolean; expectedAnonKey?: string },
): string[] {
  const errs: string[] = [];
  for (const pat of FORBIDDEN_STATIC_PATTERNS) {
    if (pat.test(content)) {
      errs.push(`Forbidden secret/wallet pattern (${pat}) detected in ${rel}`);
    }
  }
  const jwts = content.match(JWT_RE) || [];
  for (const jwt of jwts) {
    const payload = decodeJwtPayload(jwt);
    const isExpectedAnon =
      Boolean(opts.expectedAnonKey) &&
      jwt === opts.expectedAnonKey &&
      payload?.role === 'anon' &&
      !payload?.sub;
    if (!isExpectedAnon) {
      errs.push(`Forbidden or unrecognized JWT (role=${String(payload?.role ?? 'unknown')}) detected in ${rel}`);
    }
  }
  if (!opts.demoMode && /(demo\.customer@example\.invalid|DemoPassword!123|DEMO_FOUNDER_ACCOUNT)/i.test(content)) {
    errs.push(`Demo fixtures leaked into non-demo production bundle: ${rel}`);
  }
  return errs;
}

function walkDir(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkDir(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

function runCli(): void {
  const errors: string[] = [];
  const demoMode = process.env.VITE_DEMO_MODE === 'true';
  let expectedAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!expectedAnonKey && fs.existsSync('.env.local')) {
    const envContent = fs.readFileSync('.env.local', 'utf8');
    const match = envContent.match(/^VITE_(?:PUBLIC_)?SUPABASE_ANON_KEY\s*=\s*([^\r\n#]+)/m);
    if (match) expectedAnonKey = match[1].trim().replace(/^["']|["']$/g, '');
  }

  if (!fs.existsSync(LOGO_PATH)) {
    errors.push(`Missing official emblem at ${LOGO_PATH}`);
  } else {
    const buf = fs.readFileSync(LOGO_PATH);
    const hash = createHash('sha256').update(buf).digest('hex');
    if (hash !== EXPECTED_LOGO_SHA256) {
      errors.push(`Logo SHA-256 mismatch! Expected ${EXPECTED_LOGO_SHA256}, got ${hash}`);
    } else {
      console.log(`[OK] Official emblem SHA-256 verified: ${hash}`);
    }
  }

  const devDistDir = path.resolve('dev-dist');
  if (fs.existsSync(devDistDir)) {
    errors.push('Stale dev-dist/ directory detected in repository root. Remove dev-dist/ and keep it gitignored.');
  } else {
    console.log('[OK] Repository root free of dev-dist/ build artifacts.');
  }

  for (const file of walkDir(path.resolve('public'))) {
    const rel = path.relative(process.cwd(), file);
    const ext = path.extname(file).toLowerCase();
    if (FORBIDDEN_EXTENSIONS_IN_PUBLIC_OR_DIST.includes(ext)) {
      errors.push(`Forbidden file extension in public/: ${rel}`);
    }
    if (ext === '.json' && !file.endsWith('manifest.webmanifest')) {
      errors.push(`Unexpected JSON in public/: ${rel}`);
    }
    for (const prefix of FORBIDDEN_FILENAMES) {
      if (path.basename(file).includes(prefix)) {
        errors.push(`Forbidden reference document in public/: ${rel}`);
      }
    }
  }

  const distDir = path.resolve('dist');
  if (fs.existsSync(distDir)) {
    for (const file of walkDir(distDir)) {
      const rel = path.relative(process.cwd(), file);
      const ext = path.extname(file).toLowerCase();
      if (FORBIDDEN_EXTENSIONS_IN_PUBLIC_OR_DIST.includes(ext)) {
        errors.push(`Forbidden file extension in dist/: ${rel}`);
      }
      for (const prefix of FORBIDDEN_FILENAMES) {
        if (path.basename(file).includes(prefix)) {
          errors.push(`Forbidden reference document in dist/: ${rel}`);
        }
      }
      if (ext === '.js' || ext === '.html') {
        const content = fs.readFileSync(file, 'utf8');
        errors.push(...scanBundleContent(content, rel, { demoMode, expectedAnonKey }));
      }
    }
    console.log('[OK] dist/ scanned for internal documents, secrets, sourcemaps, and demo isolation.');
  } else {
    console.log('[INFO] dist/ not present yet; scanned public/ only.');
  }

  if (errors.length > 0) {
    console.error('Asset & security verification FAILED:');
    for (const err of errors) console.error(' -', err);
    process.exit(1);
  }
  console.log('[PASS] verify-assets passed cleanly.');
}

if (path.basename(process.argv[1] || '').includes('verify-assets')) {
  runCli();
}
