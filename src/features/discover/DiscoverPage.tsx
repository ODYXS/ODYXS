// "/" (public): the whole of ODYXS at a glance. One headline, the three-step loop (track, plan, understand), each card with a static
// sample preview of the tool it opens, a few honest facts, and who is behind it. The previews are made-up figures: no API call.
// Text of the identity block lives in profile.ts. Styles: theme/discover.css.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { GlassCard } from '../../components/GlassCard';
import '../../theme/discover.css';
import { IdentityCard } from './IdentityCard';
import { Icon } from '../../components/icons';

const Preview = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="dc-pv">
    <p className="dc-pv-top">
      <span>{label}</span>
      <span className="dc-tag">Sample data</span>
    </p>
    {children}
  </div>
);

const Rows = ({ rows }: { rows: [string, string][] }) => (
  <dl className="dc-rows">
    {rows.map(([term, value]) => (
      <div key={term}>
        <dt>{term}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

const Line = ({ points, plan }: { points: string; plan?: string }) => (
  <svg className="dc-line" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {plan && <polyline className="plan" points={plan} />}
    <polyline points={points} />
  </svg>
);

type Step = { title: string; copy: string; to: string; cta: string; also?: { to: string; label: string }; preview: ReactNode };

const STEPS: Step[] = [
  {
    title: 'Track your money',
    copy: 'Portfolio and cash, profit and loss you can trace, and a rule-based Risk Check.',
    to: '/dashboard',
    cta: 'Open the dashboard',
    preview: (
      <Preview label="Net worth">
        <p className="dc-fig">€12,480 <span className="dc-gain">+€640 (+6.6%)</span></p>
        <Line points="0,34 25,30 50,32 75,23 100,26 125,17 150,20 175,10 200,7" />
        <Rows rows={[['Invested', '€9,740'], ['Cash', '€2,100'], ['Risk Check', 'Moderate, 42 / 100']]} />
      </Preview>
    ),
  },
  {
    title: 'Follow your personal plan',
    copy: 'A monthly directive built from your real situation: what to keep, what to invest.',
    to: '/dashboard?tab=plan',
    cta: 'Open my plan',
    also: { to: '/savings', label: 'Try the calculator' },
    preview: (
      <Preview label="This month">
        <p className="dc-fig">Invest €200</p>
        <p className="dc-note">80% broad core ETFs, 20% your own picks.</p>
        <Line plan="0,36 200,8" points="0,36 30,33 60,27 90,26 120,19" />
        <Rows rows={[['Safety buffer', 'Complete'], ['10 years, base case', '€49,900']]} />
      </Preview>
    ),
  },
  {
    title: 'Understand what moves markets',
    copy: 'A 24h brief written by AI from linked sources, an Earnings calendar and Ask AI.',
    to: '/brief',
    cta: 'Read the Daily Brief',
    preview: (
      <Preview label="24h brief">
        <ul className="dc-news">
          <li><b>Central bank holds rates</b><span>Borrowing costs stay where they are.</span></li>
          <li><b>Chipmaker lifts its outlook</b><span>Tech holdings may move with it.</span></li>
        </ul>
        <Rows rows={[['Earnings, Thursday', 'Example Corp, Q3']]} />
        <p className="dc-ask"><b>Ask AI</b> What does this mean for me?</p>
      </Preview>
    ),
  },
];

const FACTS = ['Free to use', 'Public tools need no account', 'Informational only. Not financial advice.'];

export const DiscoverPage = () => (
  <div className="dc">
    <GlassCard
      className="dc-hero"
      eyebrow="ODYXS"
      display={<><b>Track, plan</b> <span className="lite">and <em>understand</em> your money.</span></>}
      lede="Your portfolio, your monthly plan and the market news that matters, in one place."
    />

    <ol className="dc-grid" aria-label="How ODYXS works, in three steps">
      {STEPS.map(({ title, copy, to, cta, also, preview }, i) => (
        <li key={to} className="glass-card lg dc-card">
          <div className="dc-head">
            <span className="dc-num" aria-hidden="true">{i + 1}</span>
            <h2>{title}</h2>
            <p>{copy}</p>
          </div>
          {preview}
          <div className="dc-act">
            <Link to={to} viewTransition className="dc-go">
              {cta}
              <Icon name="arrowRight" />
            </Link>
            {also && <Link to={also.to} viewTransition className="dc-try">{also.label}</Link>}
          </div>
        </li>
      ))}
    </ol>

    <ul className="dc-facts" aria-label="Good to know">
      {FACTS.map((fact) => <li key={fact}>{fact}</li>)}
    </ul>

    <IdentityCard />
  </div>
);
