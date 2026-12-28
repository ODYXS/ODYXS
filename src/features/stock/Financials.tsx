// The second tab of the stock sheet: the accounts of a company, or what the issuer of a fund publishes. A figure nobody gives reads n/a, a part
// with nothing to show is left out, and every group carries its date. Amounts are the company's, in its own currency, never the user's.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import type { CompanyFinancials, EpsSurprise, FinancialPeriod, FundDetails, FundWeights, Multiple } from '../../lib/apiTypes';
import '../../theme/financials.css';
import { publicPrice } from '../dashboard/dashboardMath';
import { fullDate } from '../dashboard/evolutionMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { SignedPct } from '../dashboard/Signed';
import { LISTINGS } from './fitMath';
import { compactMoney } from './stockMath';
import { useFinancials } from './useFinancials';
import { stockOpener, useStockSheet } from './useStockSheet';

const NA = <span className="fin-na">n/a</span>;
const percent = (n: number, digits = 1, most = digits) => `${n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: most })}%`;
const plain = (n: number, digits = 2) => n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const any = (values: (number | null)[]) => values.some((v) => v !== null);
const month = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });

const Figure = ({ name, children, sub }: { name: string; children: ReactNode; sub?: ReactNode }) => (
  <div><dt>{name}</dt><dd>{children}{sub && <span className="st-sub">{sub}</span>}</dd></div>
);

const Section = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <section className="st-sec">
    <div className="st-sec-h"><h3>{title}</h3>{note && <span className="st-sub">{note}</span>}</div>
    {children}
  </section>
);

// name, a bar, the figure: the bar repeats the figure, so it is hidden from screen readers. max: the value of a full bar.
const Bars = ({ rows, max }: { rows: readonly (readonly [name: string, pct: number | null])[]; max: number }) => (
  <dl className="fin-bars">
    {rows.map(([name, pct]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd className="fin-track" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, ((pct ?? 0) / max) * 100))}%` }} /></dd>
        <dd>{pct === null ? NA : percent(pct, max === 100 ? 1 : 2)}</dd>
      </div>
    ))}
  </dl>
);

// One column per period, around a zero line when some are losses. The figures are written out, so the columns are decoration.
const Columns = ({ title, growth, periods, value, text }: { title: string; growth?: number | null; periods: FinancialPeriod[]; value: (p: FinancialPeriod) => number | null; text: (n: number) => string }) => {
  const values = periods.map((p) => value(p) ?? 0);
  const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)];
  const span = high - low || 1;
  return (
    <div className="fin-cols">
      <p className="fin-cols-h"><b>{title}</b>{growth === null && <span className="st-sub">Change on a year before: n/a</span>}{growth != null && <span className="st-sub"><SignedPct value={growth} /> on a year before</span>}</p>
      <ol>
        {periods.map((p, i) => (
          <li key={p.end}>
            <b>{value(p) === null ? NA : text(values[i])}</b>
            <span className="fin-col" aria-hidden="true"><i className={values[i] < 0 ? 'loss' : undefined} style={{ top: `${((high - Math.max(0, values[i])) / span) * 100}%`, height: `${(Math.abs(values[i]) / span) * 100}%` }} /></span>
            <span className="st-sub">{month(p.end)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

const Trend = ({ data }: { data: CompanyFinancials }) => {
  const both = data.quarters.length > 0 && data.years.length > 0;
  const [picked, setPicked] = useState<'quarters' | 'years'>('quarters');
  const shown = both ? picked : data.quarters.length > 0 ? 'quarters' : 'years';
  const periods = data[shown];
  const last = periods[periods.length - 1];
  if (!last) return null;
  const currency = data.currency ?? '';
  const money = (n: number) => compactMoney(n, currency, 1);
  const eps = any(periods.map((p) => p.eps));
  return (
    <Section title="Revenue and earnings" note={both ? undefined : shown === 'years' ? 'By year' : 'By quarter'}>
      {both && <RadioGroup label="Period" value={picked} options={[{ value: 'quarters', label: 'Quarterly' }, { value: 'years', label: 'Annual' }]} onChange={setPicked} />}
      <Columns title="Revenue" growth={last.revenueGrowth} periods={periods} value={(p) => p.revenue} text={money} />
      {eps
        ? <Columns title="Earnings per share" growth={last.epsGrowth} periods={periods} value={(p) => p.eps} text={(n) => publicPrice(n, currency)} />
        : any(periods.map((p) => p.netIncome)) && <Columns title="Net income" periods={periods} value={(p) => p.netIncome} text={money} />}
      <p className="st-note">
        {currency && `Amounts in ${currency}, the currency the company reports in. `}
        {eps ? 'Earnings per share is worked out: net income divided by the shares outstanding at the end of the period.' : 'Earnings per share is left out: the share count is not in the same class or currency as this listing.'}
      </p>
    </Section>
  );
};

const VERDICT = { Beat: 'gain', Miss: 'loss', 'In line': 'flat' } as const;
const verdict = (s: EpsSurprise): keyof typeof VERDICT => (s.actual > s.estimate ? 'Beat' : s.actual < s.estimate ? 'Miss' : 'In line');

const Company = ({ data }: { data: CompanyFinancials }) => {
  const { multiples: m, returns: r, balance: b, analysts } = data;
  const times = (name: string, { value, asOf }: Multiple) => <Figure name={name} sub={asOf && `at ${fullDate(asOf)}`}>{value === null ? NA : plain(value, value < 10 ? 2 : 1)}</Figure>;
  const money = (n: number | null) => (n === null ? NA : compactMoney(n, data.currency ?? ''));
  const net = b.cash === null || b.debt === null ? null : b.cash - b.debt;
  const rated = analysts ? analysts.buy + analysts.hold + analysts.sell : 0;
  const valued = any(Object.values(m).map((x) => x.value));
  const earns = any(Object.values(r));
  const sheet = any([b.cash, b.debt, b.freeCashFlow, b.debtToEquity, b.currentRatio, data.dividendYield, data.payoutRatio]);
  if (!valued && !earns && !sheet && !analysts && data.years.length + data.quarters.length + data.surprises.length === 0) return <p className="st-empty fin-none">No published accounts were found for this ticker.</p>;
  return (
    <>
      {valued && (
        <Section title="Valuation" note={Object.values(m).some((x) => x.value !== null && !x.asOf) && `At the price of ${fullDate(data.asOf.slice(0, 10))}`}>
          <dl className="fin-grid">
            {times('P/E, last 12 months', m.pe)}{times('Forward P/E', m.forwardPe)}{times('PEG', m.peg)}
            {times('Price / sales', m.ps)}{times('Price / book', m.pb)}{times('EV / EBITDA', m.evEbitda)}
          </dl>
        </Section>
      )}
      {earns && (
        <Section title="Profitability" note={data.yearEnd && `12 months to ${fullDate(data.yearEnd)}`}>
          <Bars max={100} rows={[['Gross margin', r.gross], ['Operating margin', r.operating], ['Net margin', r.net], ['Return on equity', r.roe], ['Return on assets', r.roa]]} />
        </Section>
      )}
      <Trend data={data} />
      {data.surprises.length > 0 && (
        <Section title="Earnings against forecasts" note="Adjusted EPS, per Finnhub">
          <ul className="fin-list">
            {data.surprises.map((s) => (
              <li key={`${s.year}-${s.quarter}`}>
                <span>Q{s.quarter} {s.year}</span>
                <span><b>{plain(s.actual)}</b> <span className="st-sub">expected {plain(s.estimate)}</span></span>
                <span className={`fin-tag ${VERDICT[verdict(s)]}`}>{verdict(s)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {sheet && (
        <Section title="Balance sheet and cash" note={b.asOf && `At ${fullDate(b.asOf)}`}>
          <dl className="fin-grid fin-bal">
            <Figure name="Total cash">{money(b.cash)}</Figure>
            <Figure name="Total debt">{money(b.debt)}</Figure>
            <Figure name={net !== null && net < 0 ? 'Net debt' : 'Net cash'}>{net === null ? NA : <span className={`fin-tag ${net < 0 ? 'loss' : 'gain'}`}>{money(Math.abs(net))}</span>}</Figure>
            <Figure name="Free cash flow" sub={b.freeCashFlow !== null && data.yearEnd && `12 months to ${fullDate(data.yearEnd)}`}>{money(b.freeCashFlow)}</Figure>
            <Figure name="Debt / equity">{b.debtToEquity === null ? NA : plain(b.debtToEquity)}</Figure>
            <Figure name="Current ratio">{b.currentRatio === null ? NA : plain(b.currentRatio)}</Figure>
            <Figure name="Dividend yield" sub={data.dividendYield !== null && 'last 12 months'}>{data.dividendYield === null ? NA : percent(data.dividendYield, 2)}</Figure>
            <Figure name="Payout ratio" sub={data.payoutRatio !== null && 'of net income'}>{data.payoutRatio === null ? NA : percent(data.payoutRatio)}</Figure>
          </dl>
        </Section>
      )}
      {analysts && (
        <Section title="What analysts say" note={`${rated} analysts, ${month(analysts.period)}`}>
          <div className="fin-split" aria-hidden="true">{(['buy', 'hold', 'sell'] as const).map((k) => analysts[k] > 0 && <i key={k} className={k} style={{ flexGrow: analysts[k] }} />)}</div>
          <dl className="fin-grid fin-three">
            <Figure name="Buy">{analysts.buy}</Figure><Figure name="Hold">{analysts.hold}</Figure><Figure name="Sell">{analysts.sell}</Figure>
          </dl>
          <p className="st-note">Third-party opinions from Finnhub, for information only. No price target: no source open to ODYXS gives one.</p>
        </Section>
      )}
      <p className="st-note">Accounts from Yahoo Finance; the ratios are worked out from them{data.surprises.length > 0 || analysts ? ', and Finnhub fills some gaps' : ''}. n/a means no source gives the figure. Not financial advice.</p>
    </>
  );
};

const Weights = ({ title, weights, about }: { title: string; weights: FundWeights; about: string }) => (
  <Section title={title} note={`${about}${fullDate(weights.asOf)}`}>
    <Bars rows={weights.rows} max={Math.max(...weights.rows.map(([, pct]) => pct))} />
  </Section>
);

// The ten largest holdings, each a button to that company's own view (a name the app has no listing for stays text).
const Holdings = ({ weights, about, onOpen }: { weights: FundWeights; about: string; onOpen?: (ticker: string) => void }) => {
  const max = Math.max(...weights.rows.map(([, pct]) => pct));
  return (
    <Section title="Top 10 holdings" note={`${about}${fullDate(weights.asOf)}`}>
      <ul className="fin-hold">
        {weights.rows.map(([name, pct]) => {
          const ticker = LISTINGS[name]?.[0];
          const cells = <><span>{name}</span><span className="fin-track" aria-hidden="true"><i style={{ width: `${(pct / max) * 100}%` }} /></span><b>{percent(pct, 2)}</b></>;
          return (
            <li key={name}>
              {ticker ? <button type="button" title={`Open ${ticker}`} onClick={() => onOpen?.(ticker)}>{cells}<Icon name="chevronRight" /></button> : <div>{cells}</div>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
};

const Fund = ({ data, onOpen }: { data: FundDetails; onOpen?: (ticker: string) => void }) => {
  const { facts: f } = data;
  const dated = (asOf?: string) => (asOf ? `as of ${fullDate(asOf)}` : f && `read on ${fullDate(f.read)}`);
  const about = f?.ofIndex ? 'Of the index it tracks, ' : 'As of ';
  const income = <Figure name="Dividend yield" sub={data.dividendYield !== null && 'last 12 months'}>{data.dividendYield === null ? <><span>None</span><span className="st-sub">no payout found in 12 months</span></> : percent(data.dividendYield, 2)}</Figure>;
  if (!f) {
    return (
      <Section title="Fund details">
        <dl className="fin-grid">{income}</dl>
        <p>Yearly cost, size, holdings and sectors are not available here for this fund. Its issuer publishes them in the fund's factsheet.</p>
      </Section>
    );
  }
  return (
    <>
      <Section title="Fund details" note={f.assets.asOf ? `As of ${fullDate(f.assets.asOf)}` : `Read on ${fullDate(f.read)}`}>
        <dl className="fin-grid">
          <Figure name="Expense ratio (TER)" sub={dated(f.ter.asOf)}>{percent(f.ter.pct, 2, 4)}</Figure>
          <Figure name="Assets (AUM)" sub={dated(f.assets.asOf)}>{compactMoney(f.assets.value, f.assets.currency)}</Figure>
          {f.pe && <Figure name="P/E, forward" sub={dated(f.pe.asOf)}>{f.pe.value.toLocaleString(undefined, { maximumFractionDigits: 1 })}</Figure>}
          {income}
        </dl>
      </Section>
      <Holdings weights={f.holdings} about={about} onOpen={onOpen} />
      {f.sectors ? <Weights title="Sectors" weights={f.sectors} about={about} /> : <Section title="Sectors"><p className="st-sub">Not available for this fund.</p></Section>}
      <p className="st-note">
        Figures published by {f.issuer} and copied by hand on {fullDate(f.read)}; they may have moved since. <a href={f.page} target="_blank" rel="noopener noreferrer">See the fund's own page<span className="sr">, opens in a new tab</span></a>. Not financial advice.
      </p>
    </>
  );
};

export const FinancialsView = ({ data, onOpen }: { data: CompanyFinancials | FundDetails; onOpen?: (ticker: string) => void }) => (data.kind === 'fund' ? <Fund data={data} onOpen={onOpen} /> : <Company data={data} />);

export const Financials = ({ ticker }: { ticker: string }) => {
  const { data, failed, retry } = useFinancials(ticker);
  const { open } = useStockSheet();
  if (data) return <FinancialsView data={data} onOpen={(next) => open(next, stockOpener(), { from: ticker })} />;
  if (failed) return <div className="st-empty fin-none"><p role="alert">These figures could not be loaded.</p><Pill size="compact" onClick={retry}>Try again</Pill></div>;
  return <div className="fin-skel" role="status" aria-label="Loading the figures">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="dash-bone" aria-hidden="true" />)}</div>;
};
