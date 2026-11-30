/**
 * Strict input validation, currency decimal parsing, redirect sanitization,
 * and private upload allowlisting shared across client and repository boundaries.
 */

const SAFE_MAX_BDT_MINOR = 1_000_000_000; // BDT 10,000,000.00 upper bound for sanity

export function formatMinorToDecimalInput(minorUnits: number): string {
  if (!Number.isFinite(minorUnits) || !Number.isSafeInteger(minorUnits)) {
    return '0.00';
  }
  const neg = minorUnits < 0 ? '-' : '';
  const abs = Math.abs(minorUnits);
  const major = Math.floor(abs / 100);
  const poisha = abs % 100;
  return `${neg}${major}.${String(poisha).padStart(2, '0')}`;
}

export function parseDecimalBDTToMinor(
  raw: string,
  options: { allowZero?: boolean; maxMinor?: number } = {},
): { ok: true; minor: number } | { ok: false; error: string; errorBn: string } {
  const cleaned = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return {
      ok: false,
      error: 'Enter a valid non-negative BDT amount with up to 2 decimal places (e.g. 1499.50).',
      errorBn: 'সঠিক টাকার পরিমাণ দিন (সর্বোচ্চ ২ দশমিক ঘর, যেমন 1499.50)।',
    };
  }
  const [majorStr, fracStr = ''] = cleaned.split('.');
  const major = Number(majorStr);
  const poisha = Number(fracStr.padEnd(2, '0'));
  const minor = major * 100 + poisha;

  if (!Number.isSafeInteger(minor) || minor > (options.maxMinor ?? SAFE_MAX_BDT_MINOR)) {
    return {
      ok: false,
      error: 'Amount exceeds allowed safe integer limits.',
      errorBn: 'টাকার পরিমাণ অনুমোদিত সীমা অতিক্রম করেছে।',
    };
  }
  if (!options.allowZero && minor <= 0) {
    return {
      ok: false,
      error: 'Amount must be greater than zero.',
      errorBn: 'টাকার পরিমাণ শূন্যের চেয়ে বেশি হতে হবে।',
    };
  }
  return { ok: true, minor };
}

/**
 * Prevents open redirects, protocol-relative URLs, encoded traversal,
 * and unauthorized admin redirects for non-founder roles.
 */
export function sanitizeRedirectPath(
  rawRedirect: string | null | undefined,
  role: 'CUSTOMER' | 'FOUNDER_ADMIN' = 'CUSTOMER',
): string {
  const defaultTarget = role === 'FOUNDER_ADMIN' ? '/admin' : '/app';
  if (!rawRedirect || typeof rawRedirect !== 'string') return defaultTarget;

  const trimmed = rawRedirect.trim();
  if (!trimmed.startsWith('/')) return defaultTarget;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return defaultTarget;

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return defaultTarget;
  }

  if (
    decoded.includes('://') ||
    decoded.includes('..') ||
    decoded.includes('\\') ||
    decoded.includes('\r') ||
    decoded.includes('\n') ||
    decoded.toLowerCase().startsWith('/javascript:') ||
    decoded.toLowerCase().startsWith('/data:')
  ) {
    return defaultTarget;
  }

  // Strip control characters and validate pathname + search
  try {
    const parsed = new URL(trimmed, 'https://local.invalid');
    if (parsed.origin !== 'https://local.invalid') return defaultTarget;
    const cleanPath = `${parsed.pathname}${parsed.search}`;

    if (role !== 'FOUNDER_ADMIN' && cleanPath.startsWith('/admin')) {
      return '/app';
    }
    return cleanPath || defaultTarget;
  } catch {
    return defaultTarget;
  }
}

export interface FileValidationRule {
  maxBytes: number;
  allowedMimeTypes: string[];
  allowedExtensions: string[];
}

export const UPLOAD_RULES: Record<'PROOF' | 'ASSET' | 'DELIVERY' | 'PAYMENT_QR', FileValidationRule> = {
  PROOF: {
    maxBytes: 10 * 1024 * 1024, // 10 MB
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'],
    allowedExtensions: ['.png', '.jpg', '.jpeg', '.webp', '.pdf'],
  },
  PAYMENT_QR: {
    maxBytes: 5 * 1024 * 1024, // 5 MB image-only
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
    allowedExtensions: ['.png', '.jpg', '.jpeg', '.webp'],
  },
  ASSET: {
    maxBytes: 10 * 1024 * 1024, // 10 MB
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain'],
    allowedExtensions: ['.png', '.jpg', '.jpeg', '.webp', '.pdf', '.txt'],
  },
  DELIVERY: {
    maxBytes: 25 * 1024 * 1024, // 25 MB
    allowedMimeTypes: [
      'application/zip',
      'application/x-zip-compressed',
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain',
    ],
    allowedExtensions: ['.zip', '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt'],
  },
};

const BLOCKED_EXECUTABLE_EXTENSIONS = ['.svg', '.html', '.htm', '.js', '.mjs', '.cjs', '.exe', '.sh', '.bat', '.php'];

export function validatePrivateUploadFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  purpose: 'PROOF' | 'ASSET' | 'DELIVERY' | 'PAYMENT_QR',
): { ok: true; safeFileName: string } | { ok: false; error: string; errorBn: string } {
  const rule = UPLOAD_RULES[purpose];
  const lowerName = file.name.trim().toLowerCase();
  const extIdx = lowerName.lastIndexOf('.');
  const ext = extIdx >= 0 ? lowerName.slice(extIdx) : '';

  if (BLOCKED_EXECUTABLE_EXTENSIONS.includes(ext) || file.type.toLowerCase().includes('svg') || file.type.toLowerCase().includes('html')) {
    return {
      ok: false,
      error: `Executable or active markup file types (${ext || file.type}) are blocked for security.`,
      errorBn: `নিরাপত্তার স্বার্থে ${ext || file.type} ফাইল আপলোড অনুমোদিত নয়।`,
    };
  }

  if (!rule.allowedExtensions.includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file extension "${ext}". Allowed: ${rule.allowedExtensions.join(', ')}.`,
      errorBn: `অননুমোদিত ফাইল ধরন (${ext})। অনুমোদিত: ${rule.allowedExtensions.join(', ')}।`,
    };
  }

  if (file.type && !rule.allowedMimeTypes.includes(file.type.toLowerCase())) {
    return {
      ok: false,
      error: `Unsupported MIME type "${file.type}".`,
      errorBn: `অননুমোদিত ফাইল ফরম্যাট (${file.type})।`,
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > rule.maxBytes) {
    const maxMb = Math.round(rule.maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `File size must be between 1 byte and ${maxMb} MB.`,
      errorBn: `ফাইলের আকার অবশ্যই ১ বাইট থেকে ${maxMb} MB-এর মধ্যে হতে হবে।`,
    };
  }

  const safeBase = file.name
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);

  return { ok: true, safeFileName: safeBase || `upload${ext}` };
}

export function validateQrImageMagicBytes(
  bytes: Uint8Array,
  declaredMime?: string,
): { ok: true; detectedMime: 'image/png' | 'image/jpeg' | 'image/webp' } | { ok: false; error: string; errorBn: string } {
  const maxBytes = UPLOAD_RULES.PAYMENT_QR.maxBytes;
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
    return {
      ok: false,
      error: 'QR image must be between 1 byte and 5 MB.',
      errorBn: 'কিউআর ছবির আকার ১ বাইট থেকে ৫ MB-এর মধ্যে হতে হবে।',
    };
  }

  let detectedMime: 'image/png' | 'image/jpeg' | 'image/webp' | null = null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detectedMime = 'image/png';
  } else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    // JPEG: FF D8 FF
    detectedMime = 'image/jpeg';
  } else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    // WEBP: RIFF....WEBP
    detectedMime = 'image/webp';
  }

  if (!detectedMime) {
    return {
      ok: false,
      error: 'Invalid QR image binary header. Only genuine PNG, JPEG, or WEBP images are allowed.',
      errorBn: 'অবৈধ কিউআর ইমেজ ফাইল। শুধুমাত্র প্রকৃত PNG, JPEG বা WEBP ছবি অনুমোদিত।',
    };
  }

  const normalizedDeclared = (declaredMime || '').trim().toLowerCase();
  if (normalizedDeclared && normalizedDeclared !== detectedMime) {
    return {
      ok: false,
      error: `QR file content (${detectedMime}) does not match declared MIME type (${normalizedDeclared}).`,
      errorBn: `কিউআর ফাইলের প্রকৃত ধরন (${detectedMime}) ঘোষিত MIME ধরনের সাথে মিলছে না।`,
    };
  }

  return { ok: true, detectedMime };
}

export function canSubmitQuoteRequest(opts: {
  submitting: boolean;
  isOnline: boolean;
  cartLength: number;
  briefNotes: string;
}): boolean {
  if (opts.submitting || !opts.isOnline) return false;
  return opts.cartLength > 0 || opts.briefNotes.trim().length >= 5;
}
