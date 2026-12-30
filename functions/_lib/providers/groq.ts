// Groq, OpenAI-compatible chat completions (Ask AI fallback after Gemini). UNTESTED against the live API: shapes follow its docs.
// The key travels in the Authorization header only. One attempt walks an ordered model list: it moves to the next id only when
// Groq says the model is unknown or not allowed (HTTP 404 or 400); 429, 5xx and timeouts end the attempt and go to the chain.
import { postJson, postSse, ProviderError } from '../backoff';
import type { AiProvider, Env } from '../types';

const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
// Production text models from Groq's docs (2026-11-25), in the order tried after GROQ_MODEL.
export const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b'] as const;
// Small on purpose (free tier). The gpt-oss models reason first and can spend the whole cap before writing text: an empty answer is a failure.
const MAX_COMPLETION_TOKENS = 400;
const MODEL_RE = /^[A-Za-z0-9._/-]{1,64}$/; // ids like openai/gpt-oss-20b carry a slash

// The first model id that answered, kept for the isolate's life so later calls skip the dead ones.
let workingModel: string | null = null;
export const clearGroqModelMemory = () => {
  workingModel = null;
};

// Ordered, de-duplicated ids to try: the valid GROQ_MODEL first (an invalid one is dropped), then the built-in list.
export const groqModelList = (raw: string | undefined): string[] => {
  const own = raw && MODEL_RE.test(raw.trim()) ? [raw.trim()] : [];
  return [...new Set([...own, ...GROQ_MODELS])];
};

export const parseGroq = (body: unknown): string => {
  const choices = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices;
  const content = Array.isArray(choices) ? choices[0]?.message?.content : undefined;
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) throw new ProviderError('empty answer');
  return text;
};

const modelMissing = (err: unknown) => err instanceof ProviderError && (err.message === 'HTTP 404' || err.message === 'HTTP 400');

// Walks the model list with one request each; what `send` gives back for the first accepted model is the result.
const walkModels = async <T>(env: Env, send: (model: string) => Promise<T>): Promise<T> => {
  const list = groqModelList(env.GROQ_MODEL);
  const order = workingModel ? [workingModel, ...list.filter((m) => m !== workingModel)] : list;
  let last = 'HTTP 404';
  for (const model of order) {
    try {
      const result = await send(model);
      workingModel = model;
      return result;
    } catch (err) {
      if (!modelMissing(err)) throw err;
      if (model === workingModel) workingModel = null; // the remembered model was retired: forget it
      last = (err as ProviderError).message;
    }
  }
  throw new ProviderError(`${last} (all models)`);
};

// tokens: the output cap when the call names none (Ask AI's structured answers need more than the default).
export const groqProvider = (env: Env, tokens = MAX_COMPLETION_TOKENS): AiProvider => {
  const headers = { Authorization: `Bearer ${env.GROQ_API_KEY ?? ''}` };
  const bodyOf = (model: string, system: string, user: string, maxTokens: number) => ({
    model,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    max_completion_tokens: maxTokens,
    temperature: 0.2,
  });
  return {
    id: 'groq',
    configured: !!env.GROQ_API_KEY,
    answer: (system, user, signal, maxTokens = tokens) =>
      walkModels(env, async (model) => parseGroq(await postJson(ENDPOINT, headers, bodyOf(model, system, user, maxTokens), signal))),
    stream: async function* (system, user, signal) {
      for await (const event of await walkModels(env, (model) => postSse(ENDPOINT, headers, { ...bodyOf(model, system, user, tokens), stream: true }, signal))) {
        const e = event as { error?: unknown; choices?: { delta?: { content?: unknown } }[] } | null;
        if (e?.error) throw new ProviderError('stream error');
        const text = Array.isArray(e?.choices) ? e.choices[0]?.delta?.content : undefined;
        if (typeof text === 'string' && text) yield text;
      }
    },
  };
};
