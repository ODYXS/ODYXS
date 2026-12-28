// The third tab of the stock sheet. A company: how well it uses its money, how it grew, how heavy its debt is, its multiples against their own past
// and the growth its price implies. A fund: return and risk from its price history. Then what it would change for the user (PortfolioFit.tsx).
// A figure nobody gives reads n/a or is left out with one line that says so; every assumption is written next to the figure it makes.
import type { ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import type { CompanyDeepDive, DeepDiveResponse, FundDeepDive, FundSpan, GrowthRate, ImpliedGrowth, ValuationBand } from '../../lib/apiTypes';
import '../../theme/financials.css';
import '../../theme/deep-dive.css';
import { fullDate } from '../dashboard/evolutionMath';
import { indexOf } from '../plan/fundLookThrough';
import { PortfolioFit } from './PortfolioFit';
import { compactMoney } from './stockMath';
import { useDeepDive } from './useDeepDive';

const NA = <span className="fin-na">n/a</span>;
const plain = (n: number, digits = 1) => (Number(n.toFixed(digits)) || 0).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const percent = (n: number | null, signed = false) => (n === null ? NA : `${signed && n > 0 ? '+' : ''}${plain(n)}%`);
const year = (day: string) => day.slice(0, 4);
const any = (values: (number | null)[]) => values.some((v) => v !== null);

const Figure = ({ name, children, sub }: { name: string; children: ReactNode; sub?: ReactNode }) => (
  <div><dt>{name}</dt><dd>{children}{sub && <span className="st-sub">{sub}</span>}</dd></div>
);

const Section = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <section className="st-sec">
    <div className="st-sec-h"><h3>{title}</h3>{note && <span className="st-sub">{note}</span>}</div>
    {children}
  </section>
);

const Table = ({ corner, heads, rows }: { corner: string; heads: string[]; rows: [string, ...ReactNode[]][] }) => (
  <table className="dd-table">
    <thead><tr><th scope="col"><span className="sr">{corner}</span></th>{heads.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map(([name, ...cells]) => <tr key={name}><th scope="row">{name}</th>{cells.map((c, i) => <td key={heads[i]}>{c}</td>)}</tr>)}</tbody>
  </table>
);

const zone = (p: number) => (p < 0 ? 'Below its range' : p > 100 ? 'Above its range' : p < 100 / 3 ? 'Lower third' : p <= 200 / 3 ? 'Middle third' : 'Upper third');

const Band = ({ name, band }: { name: string; band: ValuationBand | null }) => (
  <div className="dd-band">
    <p><b>{name}</b> {band ? <><span className="dd-now">{plain(band.current)}</span> <span className="st-sub">{zone(band.position)}{band.asOf && `, at ${fullDate(band.asOf)}`}</span></> : NA}</p>
    {band ? (
      <>
        <span className="dd-track" aria-hidden="true"><i style={{ left: `calc((100% - 14px) * ${Math.min(100, Math.max(0, band.position)) / 100})` }} /></span>
        <p className="dd-ends st-sub"><span>Low {plain(band.low)}</span><span>High {plain(band.high)}</span></p>
        <p className="st-sub">{band.readings} quarter and year ends, {fullDate(band.from)} to {fullDate(band.to)}</p>
      </>
    ) : <p className="st-sub">Too few past readings, or no meaningful figure today.</p>}
  </div>
);

const WHY: Record<NonNullable<ImpliedGrowth['why']>, string> = {
  negative: 'No figure: the company spent more cash than it made over the last 12 months, and this method needs a positive free cash flow.',
  missing: 'No figure: this needs both a free cash flow and a market cap in the same currency and share class, and one of them is not available.',
  range: 'No figure: the price does not match any yearly growth between -50% and +100%.',
};

const Implied = ({ implied: d, past, currency }: { implied: ImpliedGrowth; past: number | null; currency: string }) => (
  <Section title="Growth the price implies" note="Reverse DCF">
    {d.growth === null || d.freeCashFlow === null || d.marketCap === null ? <p>{d.why && WHY[d.why]}</p> : (
      <>
        <p>Today's price fits a free cash flow that grows by <b>{percent(d.growth)}</b> a year for {d.years} years.{past !== null && ` Over the last three full years it changed by ${past > 0 ? '+' : ''}${plain(past)}% a year.`}</p>
        <p className="st-note">
          Assumptions: free cash flow of {compactMoney(d.freeCashFlow, currency)} over the last 12 months, market cap of {compactMoney(d.marketCap, currency)}, a {d.discountPct}% discount rate, and {plain(d.terminalPct)}% growth a year after year {d.years}. Shares paid to staff are not taken off. Other assumptions give another figure: this is a reading of the price, not a forecast.
        </p>
      </>
    )}
  </Section>
);

const Company = ({ data, fit }: { data: CompanyDeepDive; fit: ReactNode }) => {
  const { efficiency: e, growth: g, stress: s, margins, bands } = data;
  const bySource: [string, GrowthRate][] = [['Revenue', g.revenue], ['Earnings per share', g.eps], ['Free cash flow', g.fcf]];
  const five = any(bySource.map(([, r]) => r.y5));
  const three = any(bySource.map(([, r]) => r.y3));
  const cover = s.interestCoverage;
  return (
    <>
      <Section title="Capital efficiency and cash quality" note={data.yearEnd && `12 months to ${fullDate(data.yearEnd)}`}>
        <dl className="fin-grid">
          <Figure name="ROIC" sub="after tax, on capital invested">{percent(e.roic)}</Figure>
          <Figure name="FCF yield" sub="of market cap">{percent(e.fcfYield)}</Figure>
          <Figure name="FCF conversion" sub="of net income">{percent(e.fcfConversion)}</Figure>
          <Figure name="CapEx" sub="of revenue">{percent(e.capex)}</Figure>
          <Figure name="Stock-based pay" sub="of revenue">{percent(e.sbc)}</Figure>
          <Figure name="Share count" sub={e.shareChange === null ? 'on a year before' : e.shareChange < -0.05 ? 'on a year before: net buybacks' : e.shareChange > 0.05 ? 'on a year before: dilution' : 'on a year before: stable'}>{percent(e.shareChange, true)}</Figure>
        </dl>
        <p className="st-note">FCF is free cash flow: cash from operations less CapEx, the money put into equipment and buildings.</p>
      </Section>

      {(three || five || margins.length > 0) && (
        <Section title="Growth over several years" note={three && g.from && g.to && `${fullDate(g.from)} to ${fullDate(g.to)}`}>
          {(three || five) && <Table corner="Yearly growth" heads={['3 years, a year', ...(five ? ['5 years, a year'] : [])]} rows={bySource.map(([name, r]) => [name, percent(r.y3, true), ...(five ? [percent(r.y5, true)] : [])])} />}
          {margins.length > 1 && <Table corner="Margin" heads={margins.map((m) => year(m.end))} rows={[['Gross margin', ...margins.map((m) => percent(m.gross))], ['Operating margin', ...margins.map((m) => percent(m.operating))], ['FCF margin', ...margins.map((m) => percent(m.fcf))]]} />}
          <p className="st-note">{five ? 'Five-year figures from Finnhub.' : 'Five-year growth is not available: the source gives four years of accounts.'} Growth from or to a loss has no yearly rate.</p>
        </Section>
      )}

      <Section title="Debt and safety" note={data.sheetEnd && `At ${fullDate(data.sheetEnd)}`}>
        <dl className="fin-grid">
          <Figure name="Net debt / EBITDA" sub={s.netDebtToEbitda !== null && s.netDebtToEbitda < 0 && 'more cash than debt'}>{s.netDebtToEbitda === null ? NA : s.netDebtToEbitda < 0 ? 'Net cash' : plain(s.netDebtToEbitda, 2)}</Figure>
          <Figure name="Interest coverage" sub={cover.value !== null && (cover.asOf ? `year to ${fullDate(cover.asOf)}` : 'operating income / interest')}>{cover.value === null ? NA : `${plain(cover.value)}×`}</Figure>
          <Figure name="Quick ratio" sub={s.quickRatio !== null && 'cash and receivables / short-term debts'}>{s.quickRatio === null ? NA : plain(s.quickRatio, 2)}</Figure>
        </dl>
        <p className="st-note">Institutional and insider ownership, short interest and days to cover are not available: no source open to ODYXS gives them.</p>
      </Section>

      <Section title="Valuation against its own past">
        <div className="dd-bands"><Band name="P/E" band={bands.pe} /><Band name="EV / EBITDA" band={bands.evEbitda} /></div>
        <p className="st-note">Past readings are Yahoo Finance's own, up to four or five years back depending on the company. Low against its past does not mean cheap.</p>
      </Section>

      <Implied implied={data.implied} past={g.fcf.y3} currency={data.listing} />
      {fit}
      <p className="st-note">Accounts from Yahoo Finance; the figures are worked out from them. n/a means no source gives the figure, or it would mix two currencies or periods. For information only, not financial advice.</p>
    </>
  );
};

const Fund = ({ data, fit }: { data: FundDeepDive; fit: ReactNode }) => {
  const spans = ([['3 years', data.y3], ['5 years', data.y5]] as const).filter((s): s is readonly ['3 years' | '5 years', FundSpan] => s[1] !== null);
  const index = indexOf(data.symbol);
  const last = spans[0]?.[1].to;
  return (
    <>
      <Section title="Return and risk" note={last && `To ${fullDate(last)}, in ${data.listing}`}>
        {spans.length === 0 ? <p>Not available: this needs at least three years of prices.</p> : (
          <>
            <Table corner="Figure" heads={spans.map(([name]) => name)} rows={[
              ['Return a year', ...spans.map(([, s]) => percent(s.annualReturn, true))],
              ['Largest fall', ...spans.map(([, s]) => percent(-s.maxDrawdown))],
              ['Volatility a year', ...spans.map(([, s]) => percent(s.volatility))],
              ['Sharpe ratio', ...spans.map(([, s]) => (s.sharpe === null ? NA : plain(s.sharpe, 2)))],
            ]} />
            <p className="st-note">
              From daily closes, {data.adjusted ? 'with dividends counted as reinvested' : 'without dividends: the source gave no adjusted prices'}. The Sharpe ratio is the return above an assumed {data.riskFreePct}% a year without risk, divided by the volatility. Past returns say nothing certain about the next ones.
              {spans.length === 1 && ' Five years are not shown: the price history is shorter.'}
            </p>
          </>
        )}
      </Section>
      <Section title="What is inside" note={index && `${index.name}, ${fullDate(index.asOf)}`}>
        {index?.us != null && <p>About <b>{plain(index.us, 0)}%</b> of the {index.name} index it tracks is in US companies.</p>}
        <p className="st-note">Not available from a source open to ODYXS: tracking error, the fund's P/E and P/B, {index?.us == null ? 'countries' : 'other countries'}, and the split between large, mid and small companies. The fund's factsheet has them.</p>
      </Section>
      {fit}
      <p className="st-note">Prices from Yahoo Finance. For information only, not financial advice.</p>
    </>
  );
};

export const DeepDiveView = ({ data, fit }: { data: DeepDiveResponse; fit?: ReactNode }) => (data.kind === 'fund' ? <Fund data={data} fit={fit} /> : <Company data={data} fit={fit} />);

export const DeepDive = ({ ticker }: { ticker: string }) => {
  const { data, failed, retry } = useDeepDive(ticker);
  if (data) return <DeepDiveView data={data} fit={<PortfolioFit data={data} />} />;
  if (failed) return <div className="st-empty fin-none"><p role="alert">These figures could not be loaded.</p><Pill size="compact" onClick={retry}>Try again</Pill></div>;
  return <div className="fin-skel" role="status" aria-label="Loading the figures">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="dash-bone" aria-hidden="true" />)}</div>;
};
