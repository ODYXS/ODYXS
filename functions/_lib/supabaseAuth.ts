// Who is calling: the Supabase settings, the bearer token and the signed-in user, shared by every endpoint that needs an account.
// The Worker acts only with the caller's own JWT and the public anon key, so row level security decides what it may read and write; it never
// holds a service key.
import { cleanKey, cleanSupabaseUrl } from '../../src/lib/supabaseUrl';
import type { Env } from './types';

export const SUPABASE_TIMEOUT_MS = 3000;
const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export type SupabaseConfig = { url: string; key: string };

// The same public values the browser uses, read at runtime, cleaned the same way as src/lib/supabaseUrl.ts. Null = not set up.
export const supabaseConfig = (env: Env): SupabaseConfig | null => {
  const url = cleanSupabaseUrl(env.SUPABASE_URL);
  const key = cleanKey(env.SUPABASE_ANON_KEY);
  return url && key ? { url, key } : null;
};

// "Bearer <jwt>" -> the jwt, or null for a missing or malformed header (it then never reaches Supabase).
export const bearerToken = (request: Request): string | null => {
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '');
  return m && m[1].length <= 4096 && JWT_RE.test(m[1]) ? m[1] : null;
};

export const headersFor = (cfg: SupabaseConfig, jwt: string): Record<string, string> => ({ apikey: cfg.key, Authorization: `Bearer ${jwt}` });

// fetch with a hard time budget; null on a network error or a timeout (the callers turn that into a fixed message)
export const callSupabase = async (url: string, init: RequestInit): Promise<Response | null> => {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS) });
  } catch {
    return null;
  }
};

export type SignedInUser = { id: string; email: string | null }; // email: only once Supabase has confirmed it, else null

// The signed-in user from Supabase Auth, or null when the token is refused, expired or Auth cannot be reached.
export const fetchUser = async (cfg: SupabaseConfig, jwt: string): Promise<SignedInUser | null> => {
  const res = await callSupabase(`${cfg.url}/auth/v1/user`, { headers: headersFor(cfg, jwt) });
  if (!res || res.status !== 200) {
    await res?.body?.cancel().catch(() => {});
    return null;
  }
  const body = (await res.json().catch(() => null)) as { id?: unknown; email?: unknown; email_confirmed_at?: unknown } | null;
  if (typeof body?.id !== 'string' || body.id.length === 0 || body.id.length > 64) return null;
  return { id: body.id, email: typeof body.email === 'string' && typeof body.email_confirmed_at === 'string' && body.email_confirmed_at ? body.email : null };
};

export const verifyUser = async (cfg: SupabaseConfig, jwt: string): Promise<string | null> => (await fetchUser(cfg, jwt))?.id ?? null;
