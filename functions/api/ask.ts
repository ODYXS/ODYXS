// POST /api/ask { question, tickers?, stock?, page?, holdings?, risk?, history?, stream? } -> AskResponse, or AskStreamEvent lines with stream: true.
// Same-origin only, strict per-IP limit, no answer cached or stored.
// The answer is grounded in what the server reads here: the market snapshot, the data and news of the companies asked about (askContext.ts) and the
// brief (the ODYXS bot's, else the cached RSS one). News text from the client is never accepted.
// Every error carries a fixed message: never a key, an upstream body or an upstream URL.
import type { AskResponse, AskStreamEvent, Brief } from '../../src/lib/apiTypes';
import { aiProvidersFor, ASK_GROQ_TOKENS, buildUserMessage, cleanAnswer, DISCLAIMER, MAX_BODY_BYTES, parseAskBody, runAiChain, runAiStream, splitFollowUps, SYSTEM } from '../_lib/ask';
import type { AiStream } from '../_lib/ask';
import { buildContext, loadFacts } from '../_lib/askContext';
import { latestBotBrief } from '../_lib/botBrief';
import { BRIEF_KEY } from '../_lib/brief';
import { loadShared } from '../_lib/cache';
import { unsupportedFigures } from '../_lib/figureCheck';
import { errorJson, json, readCapped } from '../_lib/http';
import { getMarketSnapshot } from '../_lib/marketSnapshot';
import { askRateLimited } from '../_lib/ratelimit';
import { dayIn } from '../_lib/riskAdvice';
import type { Env } from '../_lib/types';

// Logs the figures of an answer that the model was not given: their count and themselves, never the question or the answer.
const checkFigures = (answer: string, given: string) => {
  const unknown = unsupportedFigures(answer, given);
  if (unknown.length > 0) console.warn(`ask: ${unknown.length} figure(s) not in the data: ${unknown.join(', ')}`);
};

// One `data:` line per event. The follow-ups line passes through the deltas; 'done' carries the final text without it.
const streamResponse = ({ provider, pieces, stop }: AiStream, sources: string[], given: string): Response => {
  const encoder = new TextEncoder();
  let text = '';
  const body = new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      const send = (event: AskStreamEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      const piece = await pieces.next();
      if (!piece.done) {
        text += piece.value;
        return send({ type: 'delta', text: piece.value });
      }
      const response = responseOf(text, provider, sources);
      send({ type: 'done', ...response });
      controller.close();
      checkFigures(response.answer, given); // after the answer has left
    },
    cancel: stop, // the visitor left: stop paying for the answer
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
};

const responseOf = (text: string, provider: AskResponse['provider'], sources: string[]): AskResponse => {
  const { answer, followUps } = splitFollowUps(text);
  // the text itself in the odd case of a stream that held nothing but follow-ups
  return { answer: answer || cleanAnswer(text), provider, disclaimer: DISCLAIMER, ...(followUps.length > 0 && { followUps }), ...(sources.length > 0 && { sources }) };
};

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
  const providers = aiProvidersFor(env, ASK_GROQ_TOKENS);
  if (!providers.some((p) => p.configured)) return errorJson(503, 'AI answers are not set up yet.');
  const trace: string[] = [];
  // Index numbers (cached 60 s) and the data of the companies asked about, 2.5 s at most each and nothing on failure: the answer then rests on the rest.
  const [snapshot, bot, facts] = await Promise.all([getMarketSnapshot(env), latestBotBrief(env), loadFacts(env, ask)]);
  // only what is already cached: a question never waits for, or pays for, a brief build
  // a bot brief without stories (shown as written, or a quiet day) has no headlines to give, so the RSS one is used
  const brief = bot?.stories.length ? bot : await loadShared<Brief>(env, BRIEF_KEY);
  const { blocks, sources, stories } = buildContext(facts, brief);
  const headlines = (brief?.stories ?? []).filter((s) => !stories.includes(s)).map((s) => ({ title: s.headline, source: s.sources[0]?.name, what: s.what }));
  const written = brief?.generatedAt ? dayIn(new Date(brief.generatedAt)) : undefined;
  const message = buildUserMessage(ask, snapshot, headlines, { blocks, briefDay: written === dayIn(new Date()) ? undefined : written });
  // `tried` holds only fixed codes per provider ("gemini: HTTP 429"), enough to tell a bad key from a busy provider
  const unavailable = () => json({ error: 'The AI is unavailable right now. Try again in a minute.', tried: trace }, 0, 502);
  if (ask.stream) {
    const answer = await runAiStream(providers, SYSTEM, message, trace);
    return answer ? streamResponse(answer, sources, message) : unavailable();
  }
  let full = '';
  const result = await runAiChain(providers, SYSTEM, message, undefined, trace, {
    clean: (raw) => {
      full = raw;
      return splitFollowUps(raw).answer;
    },
  });
  if (!result) return unavailable();
  const response = responseOf(full, result.provider, sources);
  checkFigures(response.answer, message);
  return json(response, 0);
};
