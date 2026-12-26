// POST /api/stress-test, Authorization: Bearer <Supabase JWT>, body StressTestRequest -> StressTestResponse (src/lib/apiTypes.ts): reasons for and
// against one idea of the Buy Next queue. Signed-in users only, same origin, per-IP and per-user limits, nothing cached or stored.
// Every error carries a fixed message: never a token, a key, an upstream body or an upstream URL.
import type { StressTestResponse } from '../../src/lib/apiTypes';
import { aiProvidersFor, DISCLAIMER, runAiChain } from '../_lib/ask';
import { ProviderError } from '../_lib/backoff';
import { errorJson, json } from '../_lib/http';
import { crossOrigin, readJsonBody } from '../_lib/postBody';
import { stressRateLimited, stressUserRateLimited } from '../_lib/ratelimit';
import { buildStressMessage, parseStress, parseStressBody, STRESS_MAX_BODY_BYTES, STRESS_MAX_TOKENS, STRESS_SYSTEM, STRESS_TIMEOUT_MS } from '../_lib/stressTest';
import { bearerToken, supabaseConfig, verifyUser } from '../_lib/supabaseAuth';
import type { Env } from '../_lib/types';

const SIGN_IN = 'Sign in to run the stress test.';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const refused = crossOrigin(request) ?? stressRateLimited(request);
  if (refused) return refused;
  const jwt = bearerToken(request);
  if (!jwt) return errorJson(401, SIGN_IN);
  const cfg = supabaseConfig(env);
  const providers = aiProvidersFor(env);
  if (!cfg || !providers.some((p) => p.configured)) return errorJson(503, 'The stress test is not set up yet.');
  const read = await readJsonBody(request, STRESS_MAX_BODY_BYTES);
  if (read instanceof Response) return read;
  const body = parseStressBody(read.value);
  if (!body) return errorJson(400, 'Invalid request.');

  const userId = await verifyUser(cfg, jwt);
  if (!userId) return errorJson(401, SIGN_IN);
  const limited = stressUserRateLimited(userId);
  if (limited) return limited;

  const trace: string[] = [];
  const result = await runAiChain(providers, STRESS_SYSTEM, buildStressMessage(body), STRESS_TIMEOUT_MS, trace, {
    maxTokens: STRESS_MAX_TOKENS,
    clean: (answer) => {
      if (!parseStress(answer, body)) throw new ProviderError('invalid answer'); // the chain then tries the next provider
      return answer;
    },
  });
  const parts = result && parseStress(result.answer, body);
  if (!parts) return json({ error: 'The AI is unavailable right now. Try again in a minute.', tried: trace }, 0, 502);
  return json({ ...parts, provider: result.provider, disclaimer: DISCLAIMER } satisfies StressTestResponse, 0);
};
