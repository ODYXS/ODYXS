// The checks every JSON POST starts with: same origin, JSON only, a capped body. Error texts are fixed.
import { errorJson, readCapped } from './http';

// Browsers always send Origin on a POST, so a foreign page cannot use an endpoint from a visitor's browser. A script sends none.
export const crossOrigin = (request: Request): Response | null => {
  const origin = request.headers.get('Origin');
  return origin !== null && origin !== new URL(request.url).origin ? errorJson(403, 'Forbidden.') : null;
};

// The parsed JSON body, or the 400 to answer with.
export const readJsonBody = async (request: Request, maxBytes: number): Promise<{ value: unknown } | Response> => {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('Content-Type') ?? '')) return errorJson(400, 'Send the request as JSON.');
  try {
    const text = await readCapped(request, maxBytes);
    return text === null ? errorJson(400, 'Request too large.') : { value: JSON.parse(text) };
  } catch {
    return errorJson(400, 'Invalid request.');
  }
};
