// Import positions from pasted lines or a file, read in this browser only. Preview first (counts, a plain reason per row, duplicates flagged and
// left unticked), then the ticked rows are added one by one; a failure does not stop the others and only the failed ones can be retried.
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Pill } from '../../components/Pill';
import { MASKED } from '../../lib/currency';
import { safeMoney } from '../dashboard/dashboardMath';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Dialog } from '../dashboard/Dialog';
import { formatBuyDate } from '../dashboard/positionGroups';
import { usePortfolio } from '../portfolio/PortfolioContext';
import '../../theme/io.css';
import { IMPORT_MAX_BYTES, parseImport } from './csvMath';
import type { ImportRow } from './csvMath';
import { addAll, isHeld, toInput } from './ioMath';
import type { Entry, Failure } from './ioMath';

type Ok = Extract<ImportRow, { status: 'ok' }>;

export const ImportDialog = ({ opener, onClose }: { opener: HTMLElement | null; onClose: () => void }) => {
  const { positions, extras } = usePortfolio();
  const { format, hidden } = useCurrency();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ImportRow[] | null>(null); // set = the preview
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set()); // lines already held when the preview was made
  const [problem, setProblem] = useState<string | null>(null);
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ added: number; failed: Failure[] } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);

  // the button that was pressed is gone with its step: the new step's first line takes the keyboard
  useEffect(() => summary.current?.focus(), [rows, result]);

  const preview = (source: string) => {
    const parsed = parseImport(source);
    setProblem(parsed.ok ? null : parsed.reason);
    if (!parsed.ok) return;
    const ok = parsed.rows.filter((r): r is Ok => r.status === 'ok');
    const dup = new Set(ok.filter((r) => isHeld(r.draft, positions.items)).map((r) => r.line));
    setHeld(dup);
    setPicked(new Set(ok.filter((r) => !dup.has(r.line)).map((r) => r.line)));
    setRows(parsed.rows);
  };

  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = ''; // the same file can be chosen again
    if (!chosen) return;
    if (chosen.size > IMPORT_MAX_BYTES) return setProblem('This is larger than 200 KB. Import a smaller file.');
    try {
      const content = await chosen.text();
      setText(content);
      preview(content);
    } catch {
      setProblem('This file could not be read.');
    }
  };

  const run = async (entries: Entry[], before = 0) => {
    setResult(null);
    setRunning({ done: 0, total: entries.length });
    const out = await addAll(entries, (e) => positions.add(toInput(e.draft, extras)), (done) => setRunning({ done, total: entries.length }));
    setRunning(null);
    setResult({ added: before + out.added.length, failed: out.failed });
  };

  const toggle = (line: number) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (!next.delete(line)) next.add(line);
      return next;
    });

  const ready = (rows ?? []).filter((r): r is Ok => r.status === 'ok');
  const count = (status: ImportRow['status']) => (rows ?? []).filter((r) => r.status === status).length;
  const tally = ([[ready.length - held.size, 'ready'], [held.size, 'already held'], [count('needs-ticker'), 'without a ticker'], [count('skipped'), 'skipped'], [count('error'), 'with problems']] as const)
    .filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`).join(', ') || 'Nothing to import';
  const chosen = ready.filter((r) => picked.has(r.line));
  const describe = (d: Ok['draft']) => `${d.ticker}, ${hidden ? MASKED : d.quantity} at ${safeMoney(format, d.buy_price, d.currency)}, ${formatBuyDate(d.buy_date)}`;

  return (
    <Dialog titleId="io-title" title="Import positions" opener={opener} busy={running !== null} onClose={onClose}>
      {running ? (
        <div className="io">
          <p role="status">Adding {Math.min(running.done + 1, running.total)} of {running.total}</p>
          <progress className="io-bar" value={running.done} max={running.total} aria-label="Import progress" />
        </div>
      ) : result ? (
        <div className="io">
          <p ref={summary} tabIndex={-1} role="status">
            Added {result.added} {result.added === 1 ? 'position' : 'positions'}.
            {result.failed.length > 0 && ` ${result.failed.length} could not be added:`}
          </p>
          {result.failed.length > 0 && (
            <ul className="io-rows">
              {result.failed.map((f) => <li key={f.line}>Line {f.line}: {describe(f.draft)}<span className="io-why bad">{f.message}</span></li>)}
            </ul>
          )}
          <div className="dash-actions">
            {result.failed.length > 0 && <Pill onClick={() => void run(result.failed, result.added)}>Retry the {result.failed.length} failed</Pill>}
            <Pill variant="primary" onClick={onClose}>Done</Pill>
          </div>
        </div>
      ) : rows ? (
        <div className="io">
          <p ref={summary} tabIndex={-1} className="io-counts">
            {tally}
          </p>
          <p className="dash-hint">Tickers are not checked against the market.{extras === false && ' Fees are not available yet, so they are left out.'}</p>
          <ul className="io-rows">
            {rows.map((r) => (
              <li key={r.line}>
                {r.status === 'ok' ? (
                  <label className="io-pick">
                    <input type="checkbox" checked={picked.has(r.line)} onChange={() => toggle(r.line)} />
                    <span>
                      Line {r.line}: {describe(r.draft)}
                      {held.has(r.line) && <span className="io-why">Same as a position you hold. Tick to add it anyway.</span>}
                    </span>
                  </label>
                ) : (
                  <>Line {r.line}<span className={`io-why${r.status === 'error' ? ' bad' : ''}`}>{r.reason}</span></>
                )}
              </li>
            ))}
          </ul>
          <div className="dash-actions">
            <Pill onClick={() => setRows(null)}>Back</Pill>
            <Pill variant="primary" disabled={chosen.length === 0} onClick={() => void run(chosen)}>Add {chosen.length} {chosen.length === 1 ? 'position' : 'positions'}</Pill>
          </div>
        </div>
      ) : (
        <div className="io">
          <p className="dash-hint">Works with most broker exports that have ticker, quantity, price and date columns. The file is read in your browser and never uploaded.</p>
          <label htmlFor="io-text">Paste lines or a CSV</label>
          <textarea id="io-text" className="io-text" data-autofocus rows={7} spellCheck={false} value={text} placeholder={'AAPL 12 150.20 2024-03-04\nMC.PA 4 820 2024-06-10'}
            aria-describedby={problem ? 'io-err' : undefined} onChange={(e) => { setText(e.target.value); setProblem(null); }} />
          {problem && <p id="io-err" className="dash-err" role="alert">{problem}</p>}
          <input ref={file} type="file" accept=".csv,.txt,.tsv,.json" hidden onChange={(e) => void load(e)} />
          <div className="dash-actions">
            <Pill onClick={() => file.current?.click()}>Choose a file</Pill>
            <Pill variant="primary" disabled={text.trim() === ''} onClick={() => preview(text)}>Preview</Pill>
          </div>
        </div>
      )}
    </Dialog>
  );
};
