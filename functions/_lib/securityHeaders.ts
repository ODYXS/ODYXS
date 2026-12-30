// Security headers for every answer the Worker makes. public/_headers holds the same set for the static files, which skip the Worker;
// tests/functions-security-headers.test.ts keeps the two equal, so change both.

// What the app loads: its own files, Google Fonts (stylesheet, then font files), Supabase (REST, auth, realtime) and blob: for the preview of
// a chosen screenshot. Styles need 'unsafe-inline': index.html and kit/design.js write style attributes. Google sign-in is a page navigation,
// which no directive here limits.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' blob:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
  'Content-Security-Policy': CSP,
};

// A copy, because the headers of a redirect or of an asset answer cannot be changed. set, not append: an asset answer may already carry them.
export const withSecurityHeaders = (res: Response): Response => {
  const out = new Response(res.body, res);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  return out;
};
