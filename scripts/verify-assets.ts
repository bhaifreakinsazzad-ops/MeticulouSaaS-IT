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

const FORBIDDEN_BUNDLE_PATTERNS = [
  /SERVICE_ROLE_KEY/i,
  /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}/, // hardcoded JWT
  /(?:^|[^\d.])(?:\+?88)?01[3-9]\d{8}(?!\d)/, // BD mobile phone numbers accidentally leaked in public JS
];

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

const errors: string[] = [];

// 1. Verify official emblem bytes match exact SHA-256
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

// 1b. Verify dev-dist build artifact directory is absent (CIO-014 hygiene gate)
const devDistDir = path.resolve('dev-dist');
if (fs.existsSync(devDistDir)) {
  errors.push('Stale dev-dist/ directory detected in repository root. Remove dev-dist/ and keep it gitignored.');
} else {
  console.log('[OK] Repository root free of dev-dist/ build artifacts.');
}

// 2. Scan public/ for forbidden non-public files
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

// 3. Scan dist/ if built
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
      for (const pat of FORBIDDEN_BUNDLE_PATTERNS) {
        if (pat.test(content)) {
          errors.push(`Forbidden secret/wallet pattern (${pat}) detected in ${rel}`);
        }
      }
      if (process.env.VITE_DEMO_MODE !== 'true' && /(demo\.customer@example\.invalid|DemoPassword!123|DEMO_FOUNDER_ACCOUNT)/i.test(content)) {
        errors.push(`Demo fixtures leaked into non-demo production bundle: ${rel}`);
      }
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
