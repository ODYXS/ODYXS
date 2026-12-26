// Ask AI answer area: three expandable rows, at most one open. Opening a starter topic asks it; a question typed in the header search
// takes the front row. Answers are plain text rendered as text nodes (never HTML). State lives in useAsk. AskInfo is the "i" beside the Ask AI
// button: where the question goes and what comes back.
import { Link } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import { Popover } from '../../components/Popover';
import { describeEntry, paragraphs } from './askAi';
import type { AskEntry } from './askAi';
import { ExpandableCard } from './ExpandableCard';

type AskPreviewProps = { entries: readonly AskEntry[]; openId: string | null; onToggle: (id: string, open: boolean) => void; onRetry: (id: string) => void };

const Answer = ({ entry, onRetry }: { entry: AskEntry; onRetry: () => void }) => {
  if (entry.status === 'ready' && entry.answer)
    return (
      <>
        <div className="nl-ask-a">{paragraphs(entry.answer).map((p, n) => <p key={n}>{p}</p>)}</div>
      </>
    );
  if (entry.status === 'error')
    return (
      <div className="nl-ask-err">
        <p className="nl-xc-note">{entry.error}</p>
        <Pill variant="ghost" size="compact" onClick={onRetry}>Try again</Pill>
      </div>
    );
  return (
    <>
      <div className="nl-xc-skel" aria-hidden="true"><i /><i /><i /></div>
      <p className="dash-muted nl-xc-note">Thinking</p>
    </>
  );
};

export const AskPreview = ({ entries, openId, onToggle, onRetry }: AskPreviewProps) => {
  const open = entries.find((e) => e.id === openId);
  const live = !open ? '' : open.status === 'ready' ? 'Answer ready.' : open.status === 'error' ? (open.error ?? '') : 'Thinking about your question.';
  return (
    <section className="nl-demo" aria-labelledby="nl-demo-title">
      <h3 id="nl-demo-title" className="nl-demo-h">Ask AI</h3>
      <div className="nl-xc-row">
        {entries.map((e) => (
          <ExpandableCard key={e.id} title={e.title} description={describeEntry(e)} expanded={openId === e.id} onExpandedChange={(o) => onToggle(e.id, o)}>
            {/* the question in full: the heading is cut to one line */}
            <p className="dash-muted nl-ask-q">{e.question}</p>
            <Answer entry={e} onRetry={() => onRetry(e.id)} />
          </ExpandableCard>
        ))}
      </div>
      <div className="sr" role="status" aria-live="polite">{live}</div>
    </section>
  );
};

export const AskInfo = () => (
  <Popover
    title="About Ask AI"
    trigger={(props) => (
      <button type="button" className="po-help" aria-label="About Ask AI and your data" {...props}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v6M12 7h.01" /></svg>
      </button>
    )}>
    <p>Your question and today&apos;s headlines go to Google Gemini or Groq. When you are signed in, your ticker symbols go too, never quantities or amounts.</p>
    <p>This site stores neither the question nor the answer. Do not enter personal or sensitive information. Answers can be wrong.</p>
    <p><Link to="/legal#data">How your data is used</Link></p>
  </Popover>
);
