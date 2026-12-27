// The Ask AI answer inside the search bar. Answers are plain text rendered as text nodes (never HTML). State lives in useAsk. AskInfo is the
// "i" beside the "can be wrong" line: where the question goes and what comes back.
import { Link } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import { Popover } from '../../components/Popover';
import { paragraphs, PROVIDER_LABEL } from './askAi';
import type { AskEntry } from './askAi';

const Answer = ({ entry, onRetry }: { entry: AskEntry; onRetry: () => void }) => {
  if (entry.status === 'ready' && entry.answer)
    return (
      <>
        <div className="qj-text">{paragraphs(entry.answer).map((p, n) => <p key={n}>{p}</p>)}</div>
        {entry.provider && <p className="qj-note">Answered by {PROVIDER_LABEL[entry.provider]}</p>}
      </>
    );
  if (entry.status === 'error')
    return (
      <div className="qj-err">
        <p className="qj-note">{entry.error}</p>
        <Pill variant="ghost" size="compact" onClick={onRetry}>Try again</Pill>
      </div>
    );
  return (
    <>
      <div className="qj-skel" aria-hidden="true"><i /><i /><i /></div>
      <p className="qj-note">Thinking</p>
    </>
  );
};

export const AskPreview = ({ entry, onRetry }: { entry: AskEntry; onRetry: () => void }) => (
  <section className="qj-ans" aria-label="Answer">
    <p className="qj-note">{entry.question}</p>
    <Answer entry={entry} onRetry={onRetry} />
  </section>
);

export const AskInfo = () => (
  <Popover
    title="About Ask AI"
    trigger={(props) => (
      <button type="button" className="po-help" aria-label="About Ask AI and your data" {...props}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v6M12 7h.01" /></svg>
      </button>
    )}>
    <p>Your question, the page you are on, the stock you have open and today&apos;s headlines go to Google Gemini or Groq. When you are signed in, your ticker symbols go too, never quantities or amounts.</p>
    <p>This site stores neither the question nor the answer. Do not enter personal or sensitive information. Answers can be wrong.</p>
    <p><Link to="/legal#data">How your data is used</Link></p>
  </Popover>
);
