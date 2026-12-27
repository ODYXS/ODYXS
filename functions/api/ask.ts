// POST /api/ask { question, tickers?, stock?, page? } -> { answer, provider, disclaimer }. Same-origin only, strict per-IP limit, nothing cached or stored.
// The answer is grounded in the headlines of today's brief (the ODYXS bot's, else the cached RSS one), read here: news text from the client is never accepted.
// Every error carries a fixed message: never a key, an upstream body or an upstream URL.
import type { Brief } from '../../src/lib/apiTypes';
import { aiProvidersFor, buildUserMessage, DISCLAIMER, MAX_BODY_BYTES, parseAskBody, runAiChain, SYSTEM } from '../_lib/ask';
import { latestBotBrief } from '../_lib/botBrief';
import { BRIEF_KEY } from '../_lib/brief';
import { loadShared } from '../_lib/cache';
import { errorJson, json, readCapped } from '../_lib/http';
import { getMarketSnapshot } from '../_lib/marketSnapshot';
import { askRateLimited } from '../_lib/ratelimit';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  // Best-effort anti-abuse: browsers always send Origin on a POST, so a foreign page cannot use this endpoint from a visitor's browser.
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== new URL(request.url).origin) return errorJson(403, 'Forbidden.');
  const limited = askRateLimited(request);
  if (limited) return limited;
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('Content-Type') ?? '')) return errorJson(400, 'Send the question as JSON.');
  let text: string | null;
  try {
    text = await readCapped(request, MAX_BODY_BYTES);
  } catch {
    return errorJson(400, 'Invalid request.');
  }
  if (text === null) return errorJson(400, 'Request too large.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return errorJson(400, 'Invalid request.');
  }
  const ask = parseAskBody(raw);
  if (!ask) return errorJson(400, 'Invalid request. The question must be 3 to 500 characters.');
  const providers = aiProvidersFor(env);
  if (!providers.some((p) => p.configured)) return errorJson(503, 'AI answers are not set up yet.');
  const trace: string[] = [];
  // Index numbers for "today" questions: cached 60 s, 2.5 s at most, null on any failure (the answer then rests on the headlines alone).
  const [snapshot, bot] = await Promise.all([getMarketSnapshot(env), latestBotBrief(env)]);
  // only what is already cached: a question never waits for, or pays for, a brief build
  // a bot brief without stories (shown as written, or a quiet day) has no headlines to give, so the RSS one is used
  const brief = bot?.stories.length ? bot : await loadShared<Brief>(env, BRIEF_KEY);
  const headlines = (brief?.stories ?? []).map((s) => ({ title: s.headline, source: s.sources[0]?.name }));
  const result = await runAiChain(providers, SYSTEM, buildUserMessage(ask, snapshot, headlines), undefined, trace);
  // `tried` holds only fixed codes per provider ("gemini: HTTP 429"), enough to tell a bad key from a busy provider
  if (!result) return json({ error: 'The AI is unavailable right now. Try again in a minute.', tried: trace }, 0, 502);
  return json({ ...result, disclaimer: DISCLAIMER }, 0);
};
