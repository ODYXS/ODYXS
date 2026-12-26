// The owner's publish: POST /api/brief with the signed-in user's access token. The server formats the text once and stores it.
// Every failure has a fixed friendly text: never the server's message, never the token.
import type { PublishBriefResponse } from '../../lib/apiTypes';
import { PROVIDER_LABEL } from './askAi';
import type { GrokPayload } from './grokBrief';
import { OFFLINE } from './grokData';

export const PUBLISH_TIMEOUT_MS = 60_000;

export type PublishResult = { ok: true; line: string; brief: PublishBriefResponse['brief'] } | { ok: false; message: string };

const FAILED = 'Could not publish. Please try again.';
const ERRORS: Record<number, string> = {
  400: 'That text could not be read as a brief.',
  401: 'Your sign-in has expired. Sign in again, then publish.',
  403: 'Only the site owner can publish.',
  413: 'That text is too long.',
  429: 'Too many publishes. Wait a minute and try again.',
  503: 'Publishing is not set up yet.',
};

export const publishBrief = async (payload: GrokPayload, token: () => Promise<string | null>, send: typeof fetch = fetch): Promise<PublishResult> => {
  try {
    const jwt = await token();
    if (!jwt) return { ok: false, message: ERRORS[401]! };
    const res = await send('/api/brief', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ text: payload.raw_text, ...(payload.title ? { title: payload.title } : {}) }),
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, message: ERRORS[res.status] ?? FAILED };
    const data = (await res.json().catch(() => null)) as PublishBriefResponse | null;
    if (!data?.ok || !data.brief) return { ok: false, message: FAILED };
    const by = data.brief.formatter ? PROVIDER_LABEL[data.brief.formatter] : null;
    const line = data.mode === 'editorial' ? `Published and formatted${by ? ` by ${by}` : ''}.` : 'Published. It could not be formatted, so it is shown as written.';
    return { ok: true, line, brief: data.brief };
  } catch (err) {
    const late = err instanceof Error && err.name === 'TimeoutError';
    return { ok: false, message: late ? 'Publishing took too long. Reload the page to see whether it went out before you try again.' : OFFLINE };
  }
};
