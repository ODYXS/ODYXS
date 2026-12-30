// "/legal" (public): a plain-language notice, one card per section, with a contents list (a sticky rail on desktop, a pill strip below) that marks
// the section being read. Wording is facts about this code base; contents links are plain hash Links (no page transition): app/useHashScroll.ts
// glides to the section. The data sources live in legalContent.ts, the publisher name and email in discover/profile.ts. Styles: theme/legal.css.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { GlassCard } from '../../components/GlassCard';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import '../../theme/legal.css';
import { openConsentPreferences } from '../cookies/consentStore';
import { contactEmail, PROFILE } from '../discover/profile';
import { AI_NOTICE, formatDate, LAST_UPDATED, SOURCES, STORAGE_ITEMS } from './legalContent';

const CONTENTS = [
  ['informational', 'Informational only'],
  ['liability', 'No liability'],
  ['data', 'Data sources and accuracy'],
  ['infrastructure', 'Infrastructure'],
  ['accounts', 'Accounts and your data'],
  ['cookies', 'Cookies and local storage'],
  ['publisher', 'Publisher and contact'],
  ['copyright', 'Copyright'],
] as const;

type SectionId = (typeof CONTENTS)[number][0];

// The section being read: the one crossing a line a fifth down the screen. At the foot of the page the last ones cannot reach that line, so there
// it is the one the address names (when it is one of those), else the last.
const useCurrentSection = (hash: string) => {
  const [read, setRead] = useState<string>(CONTENTS[0][0]);
  const [atEnd, setAtEnd] = useState(false);
  const end = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const sections = CONTENTS.map(([id]) => document.getElementById(id) as HTMLElement);
    const crossing = new Set<Element>();
    const line = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) crossing.add(e.target); else crossing.delete(e.target);
      const now = sections.find((s) => crossing.has(s)) ?? (sections[0].getBoundingClientRect().top > innerHeight / 5 ? sections[0] : undefined);
      if (now) setRead(now.id);
    }, { rootMargin: '-20% 0px -79% 0px' });
    const foot = new IntersectionObserver((entries) => setAtEnd(entries[entries.length - 1].isIntersecting)); // a jump can queue two: the last is now
    sections.forEach((s) => line.observe(s));
    if (end.current) foot.observe(end.current);
    return () => { line.disconnect(); foot.disconnect(); };
  }, []);
  const named = CONTENTS.slice(-3).find(([id]) => `#${id}` === hash)?.[0];
  return { current: atEnd ? named ?? CONTENTS[CONTENTS.length - 1][0] : read, end };
};

// one section as a card: its number as a badge in the heading, then one plain line that sums it up
const Section = ({ id, summary, children }: { id: SectionId; summary: ReactNode; children: ReactNode }) => {
  const at = CONTENTS.findIndex(([key]) => key === id);
  return (
    <section id={id} className="lgl-sec" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}><span className="lgl-num">{String(at + 1).padStart(2, '0')}</span> {CONTENTS[at][1]}</h2>
      <p className="lgl-sum">{summary}</p>
      {children}
    </section>
  );
};

export const LegalPage = () => {
  const email = contactEmail();
  const mail = email && <a href={`mailto:${email}`}>{email}</a>;
  const { current, end } = useCurrentSection(useLocation().hash);
  return (
    <div className="lgl">
      <GlassCard
        eyebrow="Legal"
        display={<><b>Legal</b> <span className="lite">notice</span></>}
        lede={<>Last updated <time dateTime={LAST_UPDATED}>{formatDate(LAST_UPDATED)}</time>. This plain-language disclaimer is for information only. It says how ODYXS works and what it does not promise, and it is not legal advice.</>}
      />

      <div className="lgl-body">
        <nav className="lgl-toc" aria-labelledby="lgl-toc-title">
          <h2 id="lgl-toc-title">Contents</h2>
          <ol>
            {CONTENTS.map(([id, title]) => <li key={id}><Link to={`#${id}`} aria-current={current === id ? 'location' : undefined}>{title}</Link></li>)}
          </ol>
        </nav>

        <article className="lgl-col">
          <Section id="informational" summary="Information and education only, not advice.">
            <p>
              Market data, projections, news summaries and asset insights on ODYXS are for information and education. They are not financial,
              investment, legal or tax advice, and nothing here is an offer or a recommendation to buy or sell anything.
            </p>
            <p>
              The recommendations on the dashboard come from a fixed, rule-based screen of a set list of assets. They are not personal advice and do not take
              your situation, goals or risk tolerance into account.
            </p>
          </Section>

          <Section id="liability" summary="You use ODYXS at your own risk, and your decisions are your own.">
            <p>
              The creator and operator of ODYXS assume no responsibility or liability for trading decisions, financial losses or damages that result
              from using the platform. You use it at your own risk and decide for yourself.
            </p>
          </Section>

          <Section id="data" summary="Figures and news come from outside services, AI writes some of the text, and any of it can be wrong.">
            <p>ODYXS gets its data from the outside services below. Their status is stated as honestly as we know it.</p>
            <ul className="lgl-sources">
              {SOURCES.map(({ name, use, status }) => (
                <li key={name}>
                  <b>{name}</b>
                  <span>{use}</span>
                  <span className="lgl-status">{status}</span>
                </li>
              ))}
            </ul>
            <p>
              The Daily Brief normally comes from a text written by the ODYXS bot, built on Grok, an AI. The site owner publishes it, or the bot does
              with a secret key of the owner’s. When it is published, that text is sent to Google Gemini, or to Groq if Gemini fails, which puts it
              into short stories. If that fails, the text is shown as it was written. It is AI-generated, may contain errors and is not financial
              advice. Anyone can read it; only the site owner can delete a posted one.
            </p>
            <p>
              When there is no such brief from the last 24 hours, the page shows headlines, short summaries and links from the publishers’ public
              RSS feeds instead. They belong to those publishers, and every story links back to the original pages. When an AI key is set, those
              stories are rewritten by Google Gemini or Groq and can be wrong.
            </p>
            <p>
              Data can be delayed, incomplete or wrong, and a source can fail or change without notice. Check the figures at the source before you act on them.
            </p>
            <p>
              Ask AI answers are written by an AI model (Google Gemini, or Groq as a fallback). They are general information, not advice, and they can be
              wrong or out of date. Your question, the name of the page you are on, the symbol of the stock you have open and the headlines of the brief
              are sent to that provider to produce the answer. If you are signed in, it also receives the ticker symbols you hold or watch, up to 10 of
              your holdings with their weight in percent of your portfolio, and your risk score and level when the dashboard has worked them out, never
              quantities or amounts. A follow-up question is sent with the last questions and answers of the conversation (up to 3), which your browser
              keeps in memory only until you close Ask AI. To find figures and news, our server looks up the companies and funds your question names, the stock
              you have open and your largest holdings at the market data sources above: only a symbol or a name goes to them. Ask AI stores no questions and no answers. Do not enter personal or sensitive information,
              such as your name, account numbers or details of your own finances. The free tiers of these services may allow the provider to use submitted content, for example to improve their models:
              check the terms of Google and Groq before you ask.
            </p>
            <p>
              The stress test in Buy Next, only when you press it, sends the ticker you are weighing to Google Gemini, or to Groq if Gemini fails,
              with percentages and scores of your portfolio before and after that idea (weights, risk score, your largest holding’s ticker and weight,
              the split between the US and Europe), your target share of broad funds, how full your safety buffer is, your comfort level, public
              figures about the ticker and up to three headlines of the brief that mention it. Amounts and quantities are never sent. The answer is
              not stored.
            </p>
            <p>
              The daily AI check in the dashboard’s Risk check works the same way, once per account per day, and only when you press its button. It sends
              your risk figures (the score, the six factors, and up to eight tickers with their weight in percent, never amounts, quantities, prices, dates
              or account details) and the optional note you typed. Its answer is general information, not advice, and is stored in your account for that day.
            </p>
            <p>
              Add position can read a screenshot of your broker app. This is the one feature that sends your amounts to an AI, and only when you choose an
              image and press “Send to Gemini”. Your browser makes a copy of the image, scaled down if it is large, and it goes through our server to
              Google Gemini with everything visible on it: tickers, quantities, amounts, and any name or account number you have not cropped out. ODYXS does
              not store or log the image or the answer. Nothing is saved until you have checked the fields and pressed the button. What Google does with the
              image is set by its own terms, and the free tier may allow it to use submitted content: check them before you send one.
            </p>
          </Section>

          <Section id="infrastructure" summary="Cloudflare hosts the site; Supabase handles sign-in and saved data.">
            <p>
              ODYXS is hosted on Cloudflare (Workers). Sign-in and saved data are handled by Supabase, with Google sign-in. Each account can
              only read and write its own rows. The one exception is the table of posted briefs, which anyone can read and only the site owner can write. A brief the bot publishes itself is kept in Cloudflare storage for 24 hours.
            </p>
          </Section>

          <Section id="accounts" summary="Signing in is optional, and you can ask by email for your account and saved data to be deleted.">
            <p>
              Signing in is optional. The public pages, including the Daily Brief, work without an account. When you sign in, we store:
            </p>
            <ul>
              <li>your email address, as provided by your Google account;</li>
              <li>your display currency preference;</li>
              <li>your portfolio positions (ticker, quantity, buy price, date, and the fees, ETF or stock choice and note if you give them);</li>
              <li>your My Plan setup, if you fill it in: your cash balance, monthly amount, essential expenses, safety buffer, goal and comfort with risk;</li>
              <li>your watchlist, with a target price if you set one;</li>
              <li>the tickers you plan to buy next, with a planned amount if you give one;</li>
              <li>a monthly log: what you say you invested each month, and your risk score of that month;</li>
              <li>if you use the daily AI check, its answer for that day, with the date, the time and which AI wrote it.</li>
            </ul>
            <p>
              Your browser also keeps a few small items in its local storage. Section 6 lists them and says which ones need your consent.
            </p>
            <p>
              The code does not sell or share this data, and has no analytics, advertising or tracking scripts. Two things to know: the page loads the Geist
              font from Google Fonts, so Google sees a normal font request from your browser, and our servers use your IP address briefly in memory to limit
              how often the data endpoints, Ask AI, the stress test, the daily AI check and the screenshot reader are called (for the last three, your account id too). When prices load, only ticker symbols and currency codes are passed on to the data sources above, not your name or email. When you use Ask AI, your question, ticker symbols and page name go to the AI provider, with your holding weights in percent and your risk score if you are signed in, and the last turns of the conversation with a follow-up. The stress test sends the ticker with percentages and scores, never amounts or quantities. A position screenshot goes to Google Gemini with everything visible on it, amounts included, only when you send one.
            </p>
            <p>
              Only you can read a stored AI check answer: row level security limits it to your own account, and nobody can edit it. Answers older than
              30 days may be purged, and deleting your account deletes them all.
            </p>
            <p>To have your account and saved data deleted, email {mail ?? 'the address in section 7'} and say which sign-in email to remove.</p>
          </Section>

          <Section id="cookies" summary="No cookies of its own, and preferences are kept in your browser only if you allow them.">
            <p>
              ODYXS sets no cookies of its own. It keeps a few small items in your browser&rsquo;s local storage. No analytics, advertising or
              tracking cookies are used.
            </p>
            <p>Strictly necessary, always on:</p>
            <ul>
              {STORAGE_ITEMS.filter((i) => i.group === 'necessary').map((i) => <li key={i.name}><b>{i.name}</b>: {i.why};</li>)}
            </ul>
            <p>Preferences, only if you allow them:</p>
            <ul>
              {STORAGE_ITEMS.filter((i) => i.group === 'preferences').map((i) => <li key={i.name}><b>{i.name}</b>: {i.why}.</li>)}
            </ul>
            <p>
              You can change your choice at any time with{' '}
              <button type="button" className="lgl-link" onClick={openConsentPreferences}>Cookie preferences</button>
              {' '}(or Cookies in the footer), or clear the items in your browser settings.
            </p>
            <Pill className="lgl-manage" onClick={openConsentPreferences}>Manage cookie preferences</Pill>
          </Section>

          <Section id="publisher" summary={<>{PROFILE.name} publishes ODYXS and is the person to contact.</>}>
            <p>
              ODYXS is published by {PROFILE.name}. Contact: {mail}.
            </p>
          </Section>

          <Section id="copyright" summary="You are welcome to use ODYXS and share its link, but not to copy it without written permission.">
            <p>
              &copy; {new Date().getFullYear()} {PROFILE.name}. The design, code, texts and logo of ODYXS are protected by copyright. Do not copy or
              republish them without written permission. Using ODYXS, and sharing its link, is welcome.
            </p>
            <p>
              Copying ODYXS, its design or its content with automated tools or AI, to rebuild or republish them, is not allowed without written permission.
            </p>
            <p>Headlines and summaries in the Daily Brief belong to their publishers (section 3). Geist, the font, is used under the SIL Open Font Licence.</p>
          </Section>

          <p className="lgl-back" ref={end}>
            <Pill to="/"><Icon name="arrowRight" /><span>Back to Discover</span></Pill>
          </p>

          <div className="ai-note" aria-hidden="true" data-nosnippet>
            {AI_NOTICE.map((p) => <p key={p}>{p}</p>)}
          </div>
        </article>
      </div>
    </div>
  );
};
