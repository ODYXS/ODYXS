// "Next €X split", inside This Month's Plan: one amount in, a split towards the plan out, without selling anything. The rule is
// planContribution (buyNextMath.ts): the shares shown are its real ones, a safety buffer part included, never a fixed 70/30.
// When the whole amount goes to the buffer, one sentence says when the first Buy Next idea starts.
import { useState } from 'react';
import { CURRENCIES } from '../../lib/currency';
import { parseNumber } from '../../lib/compound';
import type { PortfolioRow } from '../../lib/portfolio';
import '../../theme/buynext.css';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { pricedHoldings } from '../dashboard/holdingsMath';
import type { Kind } from '../dashboard/riskMath';
import { planContribution } from '../plan/buyNextMath';
import type { ContributionLine } from '../plan/buyNextMath';
import { duration, gapOf } from '../plan/planMath';
import type { PlanModel } from '../plan/usePlanModel';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { TickerLink } from '../stock/TickerLink';
import { MoneyField } from './MoneyField';

const BUCKET: Record<ContributionLine['bucket'], { name: string; none: string }> = {
  buffer: { name: 'Safety buffer', none: 'keep it as cash' },
  core: { name: 'Broad funds', none: 'none held or queued yet' },
  conviction: { name: 'Individual stocks', none: 'none held or queued yet' },
};

type NextMoneyCardProps = { model: PlanModel; rows: PortfolioRow[]; kinds: Record<string, Kind> };

export const NextMoneyCard = ({ model: { input, directive, loading }, rows, kinds }: NextMoneyCardProps) => {
  const { buyNext, quotes } = usePortfolio();
  const { currency, format } = useCurrency();
  const [typed, setTyped] = useState<{ currency: string; text: string } | null>(null); // null = the plan's monthly amount
  const text = typed?.currency === currency ? typed.text : input.monthly > 0 ? String(input.monthly) : ''; // another display currency starts over
  const amount = text.trim() === '' ? 0 : parseNumber(text);
  const bad = !(amount >= 0);
  const kindOf = (ticker: string) => kinds[ticker.toUpperCase()] ?? quotes[ticker]?.type ?? null;

  const unpriced = rows.filter((r) => r.valuation.stale).map((r) => r.position.ticker);
  const plan = planContribution(
    amount,
    [...pricedHoldings(rows).map((h) => ({ ticker: h.ticker, value: h.value, kind: kindOf(h.ticker) })), ...unpriced.map((ticker) => ({ ticker, value: null }))],
    { corePct: directive.invest.corePct, bufferGap: gapOf(directive.buffer), queue: buyNext.items.map((i) => ({ ticker: i.ticker, kind: kindOf(i.ticker) })) },
  );
  const left = [...plan.unpriced, ...plan.unknownKind];
  const symbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;
  const next = buyNext.items[0]?.ticker; // rank 1 of the queue: tagged only where the split really names it
  const { buffer } = directive;
  const allToBuffer = plan.lines.length === 1 && plan.lines[0].bucket === 'buffer';
  const total = plan.lines.reduce((s, l) => s + l.amount, 0);
  // whole percents that add up to 100: each is the step between two rounded running totals
  const upTo = (n: number) => Math.round((plan.lines.slice(0, n).reduce((s, l) => s + l.amount, 0) / total) * 100);

  return (
    <div className="nm">
      <div className="nm-top">
        <h3 className="nm-title">Next {amount > 0 ? format(amount) : 'money'} split</h3>
        <MoneyField id="nm-amount" label={`Next amount (${symbol})`} value={text} placeholder="0" error={bad ? 'Enter an amount above 0.' : null} onChange={(t) => setTyped({ currency, text: t })} />
      </div>
      <div aria-live="polite">
        {loading ? <i className="dash-bone" role="status" aria-label="Loading your plan" />
          : plan.lines.length === 0 ? !bad && <p className="dash-empty-line">Enter an amount to see a split.</p>
          : (
            <>
              <div className="nm-bar" aria-hidden="true">{plan.lines.map((l) => <i key={l.bucket} className={l.bucket} style={{ flexGrow: l.amount / total }} />)}</div>
              <ul className="nm-lines">
                {plan.lines.map((l, i) => (
                  <li key={l.bucket} className={l.bucket}>
                    <p>
                      <b>{format(l.amount)}</b> ({upTo(i + 1) - upTo(i)}%) <span aria-hidden="true">&rarr;</span><span className="sr"> to </span> {BUCKET[l.bucket].name}
                      {l.ticker ? <>: for example <TickerLink ticker={l.ticker} />{l.ticker === next && <> <span className="dash-badge bn-next">Next up</span></>}</> : `: ${BUCKET[l.bucket].none}`}
                    </p>
                    <p className="nm-why">{l.reason}</p>
                  </li>
                ))}
              </ul>
              {allToBuffer && next && (
                <p className="nm-after">
                  Buy Next #1, <TickerLink ticker={next} />, starts once your safety buffer is full.
                  {/* a cash balance of 0 cannot be told from one never entered: no figure is given on it */}
                  {!(input.cash > 0) ? ' Add your cash balance to see what is left to fill.'
                    : <>{' '}{format(gapOf(buffer))} left to fill{buffer.state === 'building' && `, about ${duration(buffer.months)} at ${format(input.monthly)} a month`}.</>}
                </p>
              )}
            </>
          )}
      </div>
      <p className="dash-note-sm">Moves you towards your plan without selling anything. Informational, not advice.{left.length > 0 && ` Not counted (no price or unknown type): ${left.join(', ')}.`}</p>
    </div>
  );
};
