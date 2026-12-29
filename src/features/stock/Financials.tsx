// The second tab of the stock sheet: the accounts of a company, or what the issuer of a fund publishes. A figure nobody gives reads n/a, a part
// with nothing to show is left out, and every group carries its date. Amounts are the company's, in its own currency, never the user's.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import { usePhone } from '../../components/usePhone';
import type { CompanyFinancials, EpsSurprise, FinancialPeriod, FundDetails, FundWeights, Multiple } from '../../lib/apiTypes';
import '../../theme/financials.css';
import { publicPrice } from '../dashboard/dashboardMath';
import { fullDate } from '../dashboard/evolutionMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { SignedPct } from '../dashboard/Signed';
import { LISTINGS } from './fitMath';
import { BarList, Facts, Missing, NA } from './parts';
import { compactMoney } from './stockMath';
import { useFinancials } from './useFinancials';
import { stockOpener, useStockSheet } from './useStockSheet';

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
      {both && <RadioGroup className="fin-period" label="Period" value={picked} options={[{ value: 'quarters', label: 'Quarterly' }, { value: 'years', label: 'Annual' }]} onChange={setPicked} />}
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

// Phones: the two P/E figures lead, the other multiples sit in two columns, and what no source gives is one line.
const ValuationPhone = ({ multiples: m }: { multiples: CompanyFinancials['multiples'] }) => {
  const names = { pe: 'P/E (12 mo)', forwardPe: 'Forward P/E', ps: 'Price / sales', pb: 'Price / book', evEbitda: 'EV / EBITDA', peg: 'PEG' } as const;
  const keys = Object.keys(names) as (keyof typeof names)[];
  const figure = (value: number) => plain(value, value < 10 ? 2 : 1);
  const rows = (list: typeof keys) => list.flatMap((k) => {
    const { value, asOf } = m[k];
    return value === null ? [] : [{ name: names[k], value: figure(value), caption: asOf && `at ${fullDate(asOf)}` }];
  });
  const head = rows(keys.slice(0, 2));
  const rest = rows(keys.slice(2));
  const { pe, forwardPe } = m;
  return (
    <>
      {head.length > 0 && <Facts kind="tiles" rows={head} />}
      {pe.value !== null && forwardPe.value !== null && <p className="st-note">Forward P/E is {figure(forwardPe.value)}, against {figure(pe.value)} over the last 12 months.</p>}
      {rest.length > 0 && <Facts kind="two" rows={rest} />}
      <Missing names={keys.filter((k) => m[k].value === null).map((k) => names[k])} />
    </>
  );
};

// Phones: margins and returns each on their own scale.
const ProfitPhone = ({ returns: r }: { returns: CompanyFinancials['returns'] }) => (
  <>
    {r.gross !== null && r.gross > 0 && r.operating !== null && <p className="fin-take">Keeps {percent(r.gross)} of revenue after direct costs, {r.operating < 0 ? 'but' : 'and'} operating margin is {percent(r.operating)}.</p>}
    <h4 className="fin-group">Margins</h4>
    <BarList stack full={100} text={percent} rows={[['Gross margin', r.gross], ['Operating margin', r.operating], ['Net margin', r.net]]} />
    <h4 className="fin-group">Returns</h4>
    <BarList stack full={100} text={percent} rows={[['Return on equity', r.roe], ['Return on assets', r.roa]]} />
  </>
);

// Phones: cash against debt first, then cash generation, safety and dividends.
const BalancePhone = ({ data, money }: { data: CompanyFinancials; money: (n: number | null) => ReactNode }) => {
  const b = data.balance;
  const net = b.cash === null || b.debt === null ? null : b.cash - b.debt;
  const fcf = b.freeCashFlow;
  const dividends = [data.dividendYield !== null && `${percent(data.dividendYield, 2)} yield`, data.payoutRatio !== null && `${percent(data.payoutRatio)} payout`].filter(Boolean);
  return (
    <>
      {net === null ? <Facts rows={[{ name: 'Total cash', value: money(b.cash) }, { name: 'Total debt', value: money(b.debt) }]} /> : (
        <>
          <p className="fin-lead"><b className={net < 0 ? 'loss' : 'gain'}>{net < 0 ? 'Net debt' : 'Net cash'} {money(Math.abs(net))}</b><span className="st-sub">Cash minus debt</span></p>
          <BarList stack text={(n) => compactMoney(n, data.currency ?? '')} rows={[['Total cash', b.cash], ['Total debt', b.debt]]} />
        </>
      )}
      <h4 className="fin-group">Cash generation</h4>
      <Facts rows={[{ name: 'Free cash flow', caption: fcf !== null && data.yearEnd && `12 months to ${fullDate(data.yearEnd)}`, value: fcf === null ? NA : <span className={fcf < 0 ? 'loss' : 'gain'}>{fcf > 0 && '+'}{money(fcf)}</span> }]} />
      <h4 className="fin-group">Financial safety</h4>
      <Facts rows={[
        { name: 'Debt / equity', caption: 'Debt for each unit of equity', value: b.debtToEquity === null ? NA : plain(b.debtToEquity) },
        { name: 'Current ratio', caption: 'Short-term assets / short-term debts', value: b.currentRatio === null ? NA : plain(b.currentRatio) },
      ]} />
      {dividends.length > 0 && <p className="fin-take">Dividends, last 12 months: {dividends.join(' · ')}</p>}
    </>
  );
};

const Company = ({ data, phone }: { data: CompanyFinancials; phone: boolean }) => {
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
          {phone ? <ValuationPhone multiples={m} /> : (
            <dl className="fin-grid">
              {times('P/E, last 12 months', m.pe)}{times('Forward P/E', m.forwardPe)}{times('PEG', m.peg)}
              {times('Price / sales', m.ps)}{times('Price / book', m.pb)}{times('EV / EBITDA', m.evEbitda)}
            </dl>
          )}
        </Section>
      )}
      {earns && (
        <Section title="Profitability" note={data.yearEnd && `12 months to ${fullDate(data.yearEnd)}`}>
          {phone ? <ProfitPhone returns={r} /> : <BarList full={100} text={percent} rows={[['Gross margin', r.gross], ['Operating margin', r.operating], ['Net margin', r.net], ['Return on equity', r.roe], ['Return on assets', r.roa]]} />}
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
          {phone ? <BalancePhone data={data} money={money} /> : (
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
          )}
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
    <BarList rows={weights.rows} text={(n) => percent(n, 2)} />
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

export const FinancialsView = ({ data, onOpen, phone = false }: { data: CompanyFinancials | FundDetails; onOpen?: (ticker: string) => void; phone?: boolean }) => (data.kind === 'fund' ? <Fund data={data} onOpen={onOpen} /> : <Company data={data} phone={phone} />);

export const Financials = ({ ticker }: { ticker: string }) => {
  const { data, failed, retry } = useFinancials(ticker);
  const { open } = useStockSheet();
  const phone = usePhone();
  if (data) return <FinancialsView data={data} phone={phone} onOpen={(next) => open(next, stockOpener(), { from: ticker })} />;
  if (failed) return <div className="st-empty fin-none"><p role="alert">These figures could not be loaded.</p><Pill size="compact" onClick={retry}>Try again</Pill></div>;
  return <div className="fin-skel" role="status" aria-label="Loading the figures">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="dash-bone" aria-hidden="true" />)}</div>;
};
