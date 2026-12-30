// Ask AI state for the search bar: a short thread (the current question and up to three answered before it), one request in flight. A new
// request aborts the previous one and a late answer from an older one is ignored. Aborted on unmount. Kept in memory only.
import { useEffect, useRef, useState } from 'react';
import { ASK_HISTORY_MAX } from '../../lib/apiTypes';
import { askBody, askErrorMessage, askHistory, cleanQuestion, parseAskResponse, readAskStream } from './askAi';
import type { AskContext, AskEntry } from './askAi';

const TIMEOUT_MS = 40000; // over the server's worst case (context, Gemini, Groq, then the stream), so this only catches a dead connection
const VALUE_WAIT_MS = 3000; // how long a question waits for the live prices its holding weights need

// build: what goes with a question, read when it is sent. valuing: the prices behind it are still on their way.
export const useAsk = (build: (stock: string | null) => AskContext, valuing: boolean) => {
  const [thread, setThread] = useState<AskEntry[]>([]);
  const inflight = useRef<AbortController | null>(null);
  const waiting = useRef<(() => void) | null>(null);
  const latest = useRef(build);
  latest.current = build;

  useEffect(() => () => inflight.current?.abort(), []);
  useEffect(() => {
    if (!valuing) waiting.current?.();
  }, [valuing]);

  const run = (question: string, stock: string | null, before: AskEntry[]) => {
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    // what was answered stays, a half-streamed answer too; a failed or unanswered turn goes
    const past = before.flatMap((e): AskEntry[] => (e.answer ? [{ ...e, status: 'ready' }] : [])).slice(-ASK_HISTORY_MAX);
    const turn: AskEntry = { question, stock, status: 'loading' };
    setThread([...past, turn]);
    const settle = (next: Partial<AskEntry>) => {
      if (inflight.current === ctrl) setThread([...past, { ...turn, ...next }]); // else a newer request, or none, owns the state now
    };

    let late: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
      clearTimeout(late);
      if (ctrl.signal.aborted) return;
      waiting.current = null;
      fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
        body: askBody(question, latest.current(stock), askHistory(past)),
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      })
        .then(async (res) => {
          if (!res.ok) return settle({ status: 'error', error: askErrorMessage(res.status) });
          const ok = res.body && res.headers.get('Content-Type')?.startsWith('text/event-stream')
            ? await readAskStream(res.body, (answer) => settle({ answer }))
            : parseAskResponse(await res.json().catch(() => null));
          settle(ok ? { status: 'ready', answer: ok.answer, followUps: ok.followUps, sources: ok.sources } : { status: 'error', error: askErrorMessage(0) });
        })
        .catch(() => {
          if (!ctrl.signal.aborted) settle({ status: 'error', error: askErrorMessage(0) });
        });
    };
    if (!valuing) return send();
    waiting.current = send;
    late = setTimeout(send, VALUE_WAIT_MS);
  };

  // a question too short or too long is not sent
  const ask = (raw: string, stock: string | null) => {
    const question = cleanQuestion(raw);
    if (question) run(question, stock, thread);
  };

  const retry = () => {
    const last = thread[thread.length - 1];
    if (last) run(last.question, last.stock, thread.slice(0, -1));
  };

  const reset = () => {
    inflight.current?.abort();
    inflight.current = null;
    waiting.current = null;
    setThread([]);
  };

  return { thread, ask, retry, reset };
};
