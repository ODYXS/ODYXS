// Ask AI state for the search bar: one question and its answer, one request in flight. A new request aborts the previous one and a late
// answer from an older one is ignored. Aborted on unmount. Nothing is stored.
import { useEffect, useRef, useState } from 'react';
import { askBody, askErrorMessage, cleanQuestion, parseAskResponse } from './askAi';
import type { AskContext, AskEntry } from './askAi';

const TIMEOUT_MS = 25000; // the server's worst case is about 18.5 s (snapshot, Gemini, Groq), so this only catches a dead connection

export const useAsk = () => {
  const [entry, setEntry] = useState<AskEntry | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const sent = useRef<{ question: string; context: AskContext } | null>(null); // for Try again

  useEffect(() => () => inflight.current?.abort(), []);

  const run = (question: string, context: AskContext) => {
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    sent.current = { question, context };
    setEntry({ question, status: 'loading' });
    const settle = (next: Partial<AskEntry>) => {
      if (inflight.current !== ctrl) return; // a newer request, or none, owns the state now
      inflight.current = null;
      setEntry({ question, status: 'ready', ...next });
    };
    fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: askBody(question, context),
      signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(TIMEOUT_MS)]),
    })
      .then(async (res) => {
        const ok = res.ok ? parseAskResponse(await res.json().catch(() => null)) : null;
        settle(ok ? { answer: ok.answer, provider: ok.provider } : { status: 'error', error: askErrorMessage(res.ok ? 0 : res.status) });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) settle({ status: 'error', error: askErrorMessage(0) });
      });
  };

  // a question too short or too long is not sent
  const ask = (raw: string, context: AskContext) => {
    const question = cleanQuestion(raw);
    if (question) run(question, context);
  };

  const retry = () => sent.current && run(sent.current.question, sent.current.context);

  const reset = () => {
    inflight.current?.abort();
    inflight.current = null;
    setEntry(null);
  };

  return { entry, ask, retry, reset };
};
