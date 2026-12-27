// POST /api/positions/parse-screenshot, Authorization: Bearer <Supabase JWT>, body = the PNG, JPEG or WebP image -> ScreenshotResponse.
// Signed-in users only, same origin, its own per-IP and per-user limits. The image is held in memory for this one request and passed to Google
// Gemini (no other provider): the image and the answer are never stored, cached or logged. Every error carries a fixed message.
import type { ScreenshotResponse } from '../../../src/lib/apiTypes';
import { ProviderError } from '../../_lib/backoff';
import { errorJson, json, readCappedBytes } from '../../_lib/http';
import { crossOrigin } from '../../_lib/postBody';
import { askGemini } from '../../_lib/providers/gemini';
import { shotRateLimited, shotUserRateLimited } from '../../_lib/ratelimit';
import { imageType, parseScreenshot, SHOT_CONFIG, SHOT_MAX_BYTES, SHOT_SYSTEM, SHOT_TIMEOUT_MS, toBase64 } from '../../_lib/screenshot';
import { bearerToken, supabaseConfig, verifyUser } from '../../_lib/supabaseAuth';
import type { Env } from '../../_lib/types';

const SIGN_IN = 'Sign in to read a screenshot.';
const TOO_LARGE = 'The image is larger than 8 MB.';
const WRONG_TYPE = 'Send a PNG, JPEG or WebP image.';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const refused = crossOrigin(request) ?? shotRateLimited(request);
  if (refused) return refused;
  const jwt = bearerToken(request);
  if (!jwt) return errorJson(401, SIGN_IN);
  const cfg = supabaseConfig(env);
  if (!cfg || !env.GEMINI_API_KEY) return errorJson(503, 'Reading screenshots is not set up yet.');
  if (!/^image\/(png|jpeg|webp)$/i.test(request.headers.get('Content-Type') ?? '')) return errorJson(415, WRONG_TYPE);
  if (Number(request.headers.get('Content-Length')) > SHOT_MAX_BYTES) return errorJson(413, TOO_LARGE);

  // who is asking is settled before the body is read
  const userId = await verifyUser(cfg, jwt);
  if (!userId) return errorJson(401, SIGN_IN);
  const limited = shotUserRateLimited(userId);
  if (limited) return limited;

  let bytes: Uint8Array | null;
  try {
    bytes = await readCappedBytes(request, SHOT_MAX_BYTES);
  } catch {
    return errorJson(400, 'Invalid request.'); // the upload was cut off
  }
  if (!bytes) return errorJson(413, TOO_LARGE);
  const mimeType = imageType(bytes);
  if (!mimeType) return errorJson(415, WRONG_TYPE);

  try {
    const parts = [{ inlineData: { mimeType, data: toBase64(bytes) } }, { text: 'Transcribe the purchases or holdings shown in this screenshot.' }];
    const signal = AbortSignal.timeout(SHOT_TIMEOUT_MS);
    const ask = (config: Record<string, unknown>) => askGemini(env, SHOT_SYSTEM, parts, signal, config);
    // shortcut: the schema field is not verified against the live API; if Google refuses the request, ask again without it (the parser is strict anyway)
    const answer = await ask(SHOT_CONFIG).catch((err: unknown) => {
      if (!(err instanceof ProviderError) || err.message !== 'HTTP 400') throw err;
      const { responseSchema: _dropped, ...plainConfig } = SHOT_CONFIG;
      return ask(plainConfig);
    });
    const positions = parseScreenshot(answer);
    if (positions) return json({ positions } satisfies ScreenshotResponse, 0);
  } catch {
    // busy, blocked or timed out: the same fixed message
  }
  return errorJson(502, 'The screenshot could not be read right now. Try again in a minute.');
};
