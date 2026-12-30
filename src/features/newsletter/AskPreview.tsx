// The Ask AI thread inside the search bar, newest at the bottom. Answers are plain text rendered as text nodes (never HTML). State lives in
// useAsk. AskInfo is the "i" beside the "can be wrong" line: where the question goes and what comes back.
import { Link } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import { Popover } from '../../components/Popover';
import { paragraphs } from './askAi';
import type { AskEntry } from './askAi';

const Answer = ({ entry, onRetry }: { entry: AskEntry; onRetry: () => void }) => {
  if (entry.answer)
    return (
      <>
        <div className="qj-text">{paragraphs(entry.answer).map((p, n) => <p key={n}>{p}</p>)}</div>
        {entry.sources && <p className="qj-note">Data consulted: {entry.sources.join(' \u00b7 ')}</p>}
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

type PreviewProps = { thread: AskEntry[]; onRetry: () => void; onFollowUp: (question: string) => void };

export const AskPreview = ({ thread, onRetry, onFollowUp }: PreviewProps) => thread.map((entry, i) => {
  const newest = i === thread.length - 1;
  return (
    <section key={i} className="qj-ans" aria-label={newest ? 'Answer' : 'Earlier answer'} data-past={newest ? undefined : true}>
      <p className="qj-note">{entry.question}</p>
      <Answer entry={entry} onRetry={onRetry} />
      {newest && entry.status === 'ready' && entry.followUps && (
        <div className="qj-follow" role="group" aria-label="Follow-up questions">
          {entry.followUps.map((q) => <button key={q} type="button" className="qj-opt" onClick={() => onFollowUp(q)}><b>{q}</b></button>)}
        </div>
      )}
    </section>
  );
});

export const AskInfo = () => (
  <Popover
    title="About Ask AI"
    trigger={(props) => (
      <button type="button" className="po-help" aria-label="About Ask AI and your data" {...props}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v6M12 7h.01" /></svg>
      </button>
    )}>
    <p>Your question, the page you are on, the stock you have open and today&apos;s headlines go to Google Gemini or Groq. A follow-up also sends the last questions and answers (up to 3).</p>
    <p>When you are signed in, these go too: the tickers you hold or watch, your largest holdings (up to 10) with their weight in percent, and your risk score once the dashboard has worked it out. Never quantities or amounts.</p>
    <p>This site stores neither your questions nor the answers. Do not enter personal or sensitive information. Answers can be wrong.</p>
    <p><Link to="/legal#data">How your data is used</Link></p>
  </Popover>
);
