// GET /api/brief -> Brief (see src/lib/apiTypes.ts), public, no user data: the ODYXS bot's newest brief of the last 24 h, formatted when it was
// published (or once in the background when that failed or never ran), so no visitor waits for an AI. Without one, the RSS brief: stored about 3 h. When that has no story or fails, the bot's newest brief of
// the last 96 h, under its own date; 502 only when there is none of these.
// POST /api/brief { text, title? } -> { ok, mode, brief }: publishes the bot's text. Two doors: the owner's Supabase session (stored in grok_briefs
// with that same token, so row level security decides again) and, when BRIEF_INGEST_TOKEN is set, the bot itself (stored in KV).
// Every error carries a fixed message: never a token, a key, an upstream body or an upstream URL.
import { buildPayload } from '../../src/features/newsletter/grokBrief';
import type { GrokPayload } from '../../src/features/newsletter/grokBrief';
import { isOwner } from '../../src/features/newsletter/grokData';
import type { Brief, PublishBriefResponse } from '../../src/lib/apiTypes';
import { isPlainObject, onlyKeys } from '../_lib/ask';
import { briefFromRow, formatRow, isIngestToken, KEPT_HOURS, latestBotBrief, saveToKv, saveToSupabase } from '../_lib/botBrief';
import { getBrief } from '../_lib/brief';
import { errorJson, json } from '../_lib/http';
import { crossOrigin, readJsonBody } from '../_lib/postBody';
import { publisherRateLimited, publishRateLimited, rateLimited } from '../_lib/ratelimit';
import { bearerToken, fetchUser, supabaseConfig } from '../_lib/supabaseAuth';
import type { Env } from '../_lib/types';

export const PUBLISH_MAX_BODY_BYTES = 32_768; // 8000 characters, up to 3 bytes each, with room for JSON escapes
const FAILED = 'Could not publish. Please try again.';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  try {
    // never kept by the browser: a brief that was just published or deleted must show on the next load
    const bot = await latestBotBrief(env);
    if (bot) return json(bot, 0);
    const feed = await getBrief(env).catch(() => null);
    // holidays: the bot's dated brief says more than an empty or failed feed
    const brief = feed?.stories.length ? feed : ((await latestBotBrief(env, KEPT_HOURS)) ?? feed);
    return brief ? json(brief, 0) : errorJson(502, 'brief unavailable');
  } catch {
    return errorJson(502, 'brief unavailable');
  }
};

const readPublish = async (request: Request): Promise<GrokPayload | Response> => {
  const body = await readJsonBody(request, PUBLISH_MAX_BODY_BYTES);
  if (body instanceof Response) return body;
  const raw = body.value;
  if (!isPlainObject(raw) || !onlyKeys(raw, ['text', 'title']) || typeof raw.text !== 'string' || (raw.title !== undefined && typeof raw.title !== 'string')) {
    return errorJson(400, 'Invalid request. Send { text, title? }.');
  }
  const read = buildPayload(raw.text, raw.title ?? '');
  return read.ok ? read.payload : errorJson(400, read.message);
};

const published = (brief: Brief): Response => json({ ok: true, mode: brief.mode === 'editorial' ? 'editorial' : 'direct', brief } satisfies PublishBriefResponse, 0);

const publishAsBot = async (request: Request, env: Env): Promise<Response> => {
  const kv = env.MARKET_CACHE;
  if (!kv) return errorJson(503, 'The bot cannot publish yet: the MARKET_CACHE storage is not set up.');
  const payload = await readPublish(request);
  if (payload instanceof Response) return payload;
  const limited = publisherRateLimited('bot');
  if (limited) return limited;
  const row = await formatRow(env, payload);
  const brief = briefFromRow(row);
  return brief && (await saveToKv(kv, row)) ? published(brief) : errorJson(503, FAILED);
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const refused = crossOrigin(request) ?? publishRateLimited(request);
  if (refused) return refused;
  if (await isIngestToken(request, env)) return publishAsBot(request, env);

  const jwt = bearerToken(request);
  if (!jwt) return errorJson(401, 'Sign in to publish.');
  const cfg = supabaseConfig(env);
  if (!cfg) return errorJson(503, 'Publishing is not set up yet.');
  const payload = await readPublish(request);
  if (payload instanceof Response) return payload;

  const user = await fetchUser(cfg, jwt);
  if (!user) return errorJson(401, 'Sign in to publish.');
  if (!isOwner(user.email)) return errorJson(403, 'Only the site owner can publish.');
  const limited = publisherRateLimited(user.id);
  if (limited) return limited;

  const saved = await saveToSupabase(cfg, jwt, await formatRow(env, payload));
  if (saved === 'refused') return errorJson(403, 'Only the site owner can publish.');
  return saved === 'failed' ? errorJson(502, FAILED) : published(saved);
};
