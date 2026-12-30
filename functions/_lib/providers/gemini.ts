// Google Gemini (Ask AI, tried first, and the only one that reads a position screenshot). UNTESTED against the live API: request and response
// shapes follow the generateContent docs, the inlineData image and responseSchema included.
// Only answers that finished with STOP or MAX_TOKENS and carry text count; anything else throws so the chain moves to Groq.
import { postJson, postSse, ProviderError } from '../backoff';
import type { AiProvider, Env } from '../types';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
// Generous on purpose: thinking tokens can use part of this cap before any text is written.
const MAX_OUTPUT_TOKENS = 800;
const STREAM_MAX_OUTPUT_TOKENS = 2048; // Ask AI: one live answer stopped mid-sentence, most likely on thinking tokens
const MODEL_RE = /^[A-Za-z0-9._-]{1,64}$/;
export const GEMINI_RETRY_DELAY_MS = 400;

// The model id goes into the URL path, so anything outside the allowed characters falls back to the default.
export const geminiModel = (raw: string | undefined): string => (raw && MODEL_RE.test(raw.trim()) ? raw.trim() : GEMINI_DEFAULT_MODEL);

// The ONE place the key is attached. unverified: the generateContent examples send ?key=...; x-goog-api-key is documented for the
// Interactions API. To switch to the query parameter, return { query: `?key=${encodeURIComponent(key)}`, headers: {} } instead.
export const geminiAuth = (key: string): { query: string; headers: Record<string, string> } => ({ query: '', headers: { 'x-goog-api-key': key } });

type Part = { text?: unknown };
type InputPart = { text: string } | { inlineData: { mimeType: string; data: string } }; // data: base64
type GeminiBody = { promptFeedback?: { blockReason?: unknown }; candidates?: { finishReason?: unknown; content?: { parts?: Part[] } }[] };

export const parseGemini = (body: unknown): string => {
  const b = (body ?? {}) as GeminiBody;
  if (b.promptFeedback?.blockReason) throw new ProviderError('prompt blocked');
  const first = Array.isArray(b.candidates) ? b.candidates[0] : undefined;
  if (first?.finishReason !== 'STOP' && first?.finishReason !== 'MAX_TOKENS') throw new ProviderError('no finished answer');
  const parts = Array.isArray(first.content?.parts) ? first.content.parts : [];
  const text = parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim();
  if (!text) throw new ProviderError('empty answer');
  return text;
};

// 500 and 503 are usually a passing overload: one more try of the same request, inside the same time budget. Never on 429, timeouts or bad answers.
const retryOnce = async <T>(signal: AbortSignal, send: () => Promise<T>): Promise<T> => {
  try {
    return await send();
  } catch (err) {
    if (!(err instanceof ProviderError) || (err.message !== 'HTTP 503' && err.message !== 'HTTP 500')) throw err;
    await new Promise((resolve) => setTimeout(resolve, GEMINI_RETRY_DELAY_MS));
    if (signal.aborted) throw err;
    return send();
  }
};

const requestOf = (env: Env, method: string, system: string, parts: InputPart[], generationConfig: Record<string, unknown>) => {
  const auth = geminiAuth(env.GEMINI_API_KEY ?? '');
  return {
    url: `${BASE}/${encodeURIComponent(geminiModel(env.GEMINI_MODEL))}:${method}${auth.query}`,
    headers: auth.headers,
    body: { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig },
  };
};

export const askGemini = async (env: Env, system: string, parts: InputPart[], signal: AbortSignal, generationConfig: Record<string, unknown>): Promise<string> => {
  const { url, headers, body } = requestOf(env, 'generateContent', system, parts, generationConfig);
  return retryOnce(signal, async () => parseGemini(await postJson(url, headers, body, signal)));
};

// streamGenerateContent sends the same body shape in pieces; only the last one carries a finishReason.
async function* streamGemini(env: Env, system: string, user: string, signal: AbortSignal): AsyncGenerator<string> {
  const { url, headers, body } = requestOf(env, 'streamGenerateContent', system, [{ text: user }], { maxOutputTokens: STREAM_MAX_OUTPUT_TOKENS, temperature: 0.2 });
  const address = `${url}${url.includes('?') ? '&' : '?'}alt=sse`;
  for await (const event of await retryOnce(signal, () => postSse(address, headers, body, signal))) {
    const b = (event ?? {}) as GeminiBody & { error?: unknown };
    if (b.promptFeedback?.blockReason) throw new ProviderError('prompt blocked');
    if (b.error) throw new ProviderError('stream error');
    const first = Array.isArray(b.candidates) ? b.candidates[0] : undefined;
    const reason = first?.finishReason;
    if (reason && reason !== 'STOP' && reason !== 'MAX_TOKENS') throw new ProviderError('no finished answer');
    for (const p of Array.isArray(first?.content?.parts) ? first.content.parts : []) if (typeof p?.text === 'string' && p.text) yield p.text;
  }
}

export const geminiProvider = (env: Env): AiProvider => ({
  id: 'gemini',
  configured: !!env.GEMINI_API_KEY,
  answer: (system, user, signal, maxTokens = MAX_OUTPUT_TOKENS) => askGemini(env, system, [{ text: user }], signal, { maxOutputTokens: maxTokens, temperature: 0.2 }),
  stream: (system, user, signal) => streamGemini(env, system, user, signal),
});
