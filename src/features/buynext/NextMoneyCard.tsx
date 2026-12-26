// "Where should my next €X go?": one amount in, a split towards the plan out, without selling anything. The rule is planContribution (buyNextMath.ts).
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
import { gapOf } from '../plan/planMath';
import type { PlanModel } from '../plan/usePlanModel';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { TickerLink } from '../stock/TickerLink';
import { MoneyField } from './MoneyField';

const BUCKET: Record<ContributionLine['bucket'], { name: string; none: string }> = {
  buffer: { name: 'Safety buffer', none: 'your savings account' },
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

  return (
    <section className="glass-card lg dash-card" aria-labelledby="nm-title">
      <h2 id="nm-title" className="dash-h">Where should my next {amount > 0 ? format(amount) : 'money'} go?</h2>
      <div className="nm">
        <MoneyField id="nm-amount" label={`Amount to put in (${symbol})`} value={text} placeholder="0" error={bad ? 'Enter an amount above 0.' : null} onChange={(t) => setTyped({ currency, text: t })} />
        <div aria-live="polite">
          {loading ? <i className="dash-bone" role="status" aria-label="Loading your plan" />
            : plan.lines.length === 0 ? !bad && <p className="dash-empty-line">Enter an amount to see a split.</p>
            : (
              <>
                <ul className="nm-lines">
                  {plan.lines.map((l) => (
                    <li key={l.bucket}>
                      <b>{format(l.amount)}</b>
                      <p>{BUCKET[l.bucket].name}: {l.ticker ? <>for example <TickerLink ticker={l.ticker} /></> : BUCKET[l.bucket].none}<span>{l.reason}</span></p>
                    </li>
                  ))}
                </ul>
                <p className="dash-note-sm">Moves you towards your plan without selling anything. Informational, not advice.{left.length > 0 && ` Not counted (no price or unknown type): ${left.join(', ')}.`}</p>
              </>
            )}
        </div>
      </div>
    </section>
  );
};
