// The third tab of the stock sheet. A company: how well it uses its money, how it grew, how heavy its debt is, its multiples against their own past
// and the growth its price implies. A fund: return and risk from its price history. Then what it would change for the user (PortfolioFit.tsx).
// A figure nobody gives reads n/a or is left out with one line that says so; every assumption is written next to the figure it makes.
import type { ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import { usePhone } from '../../components/usePhone';
import type { CompanyDeepDive, DeepDiveResponse, FundDeepDive, FundSpan, GrowthRate, ImpliedGrowth, ValuationBand } from '../../lib/apiTypes';
import '../../theme/financials.css';
import '../../theme/deep-dive.css';
import { fullDate } from '../dashboard/evolutionMath';
import { indexOf } from '../plan/fundLookThrough';
import { barScale, pointChange } from './barScale';
import { BarList, Facts, Missing, More, NA, Track } from './parts';
import { PortfolioFit } from './PortfolioFit';
import { compactMoney } from './stockMath';
import { useDeepDive } from './useDeepDive';

const plain = (n: number, digits = 1) => (Number(n.toFixed(digits)) || 0).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const percent = (n: number | null, signed = false) => (n === null ? NA : `${signed && n > 0 ? '+' : ''}${plain(n)}%`);
const year = (day: string) => day.slice(0, 4);
const pct = (n: number) => `${plain(n)}%`;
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

const Band = ({ name, band, current = false }: { name: string; band: ValuationBand | null; current?: boolean }) => (
  <div className="dd-band">
    <p><b>{name}</b> {band ? <><span className="dd-now">{plain(band.current)}</span> <span className="st-sub">{zone(band.position)}{band.asOf && `, at ${fullDate(band.asOf)}`}</span></> : NA}</p>
    {band ? (
      <>
        <span className="dd-track" aria-hidden="true"><i style={{ left: `calc((100% - 14px) * ${Math.min(100, Math.max(0, band.position)) / 100})` }} /></span>
        <p className="dd-ends st-sub"><span>Low {plain(band.low)}</span>{current && <span>Now {plain(band.current)}</span>}<span>High {plain(band.high)}</span></p>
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

const SHORT_WHY: Record<NonNullable<ImpliedGrowth['why']>, string> = {
  negative: 'negative free cash flow',
  missing: 'free cash flow or market cap missing',
  range: 'price outside the range of this method',
};

const assumptions = (d: ImpliedGrowth, fcf: number, cap: number, currency: string) => `Assumptions: free cash flow of ${compactMoney(fcf, currency)} over the last 12 months, market cap of ${compactMoney(cap, currency)}, a ${d.discountPct}% discount rate, and ${plain(d.terminalPct)}% growth a year after year ${d.years}. Shares paid to staff are not taken off.`;

const Implied = ({ implied: d, past, currency, phone }: { implied: ImpliedGrowth; past: number | null; currency: string; phone: boolean }) => (
  <Section title="Growth the price implies" note="Reverse DCF">
    {d.growth === null || d.freeCashFlow === null || d.marketCap === null ? (
      phone ? (
        <>
          <p>Unavailable{d.why && `: ${SHORT_WHY[d.why]}`}</p>
          {d.why && <More summary="Why"><p className="st-note">{WHY[d.why]}</p></More>}
        </>
      ) : <p>{d.why && WHY[d.why]}</p>
    ) : phone ? (
      <>
        <p className="fin-lead"><b>{percent(d.growth)}</b><span className="st-sub">a year of free cash flow growth for {d.years} years fits today's price</span></p>
        <BarList stack text={pct} rows={[['Implied now', d.growth], ['Past 3 years', past]]} />
        <p className="st-note">This is a reading of the price, not a forecast.</p>
        <More summary="Assumptions"><p className="st-note">{assumptions(d, d.freeCashFlow, d.marketCap, currency)} Other assumptions give another figure.</p></More>
      </>
    ) : (
      <>
        <p>Today's price fits a free cash flow that grows by <b>{percent(d.growth)}</b> a year for {d.years} years.{past !== null && ` Over the last three full years it changed by ${past > 0 ? '+' : ''}${plain(past)}% a year.`}</p>
        <p className="st-note">{assumptions(d, d.freeCashFlow, d.marketCap, currency)} Other assumptions give another figure: this is a reading of the price, not a forecast.</p>
      </>
    )}
  </Section>
);

// ---- phones: a leading figure, simple bars, what is missing on one line and the explanations in one disclosure per section ----

const EfficiencyPhone = ({ e }: { e: CompanyDeepDive['efficiency'] }) => {
  const rows = ([
    ['CapEx', 'of revenue', e.capex, false],
    ['Stock-based pay', 'of revenue', e.sbc, false],
    ['FCF conversion', 'of net income', e.fcfConversion, false],
    ['Share count', e.shareChange === null ? 'on a year before' : e.shareChange < -0.05 ? 'on a year before: net buybacks' : e.shareChange > 0.05 ? 'on a year before: dilution' : 'on a year before: stable', e.shareChange, true],
  ] as const);
  const bars = ([['ROIC', e.roic, 'Return on invested capital'], ['FCF yield', e.fcfYield, 'Free cash flow / market cap']] as const).filter((r) => r[1] !== null);
  const missing = [...(e.roic === null ? ['ROIC'] : []), ...(e.fcfYield === null ? ['FCF yield'] : []), ...rows.filter((r) => r[2] === null).map((r) => r[0])];
  return (
    <>
      {bars.length > 0 && <BarList stack full={100} text={pct} rows={bars} />}
      <Facts rows={rows.flatMap(([name, caption, value, signed]) => (value === null ? [] : [{ name, caption, value: percent(value, signed) }]))} />
      <Missing names={missing} />
      <More summary="Definitions">
        <p className="st-note">ROIC is the return after tax on the capital invested. FCF is free cash flow: cash from operations less CapEx, the money put into equipment and buildings.</p>
      </More>
    </>
  );
};

const tinted = (n: number | null) => (n !== null && n < 0 ? <span className="loss">{percent(n, true)}</span> : percent(n, true));

const MarginsPhone = ({ margins }: { margins: CompanyDeepDive['margins'] }) => {
  const names = { gross: 'Gross margin', operating: 'Operating margin', fcf: 'FCF margin' } as const;
  const keys = Object.keys(names) as (keyof typeof names)[];
  const has = (k: keyof typeof names) => any(margins.map((m) => m[k]));
  return (
    <>
      {keys.filter(has).map((k) => {
        const moved = pointChange(margins.map((m) => m[k]));
        const latest = margins.reduce((at, m, i) => (m[k] === null ? at : i), 0);
        return (
          <div className="dd-margin" key={k}>
            <p><b>{names[k]}</b>{moved && <span className={moved.points < 0 ? 'loss' : undefined}>{moved.points > 0 && '+'}{plain(moved.points)} pts since {year(margins[moved.from].end)}</span>}</p>
            <dl>
              {margins.map((m, i) => {
                const v = m[k];
                return <div key={m.end}><dt>{year(m.end)}</dt><dd className={[i === latest && 'dd-now', v !== null && v < 0 && 'loss'].filter(Boolean).join(' ') || undefined}>{percent(v)}</dd></div>;
              })}
            </dl>
          </div>
        );
      })}
      <Missing names={keys.filter((k) => !has(k)).map((k) => names[k])} />
    </>
  );
};

// one ratio on its own scale, with a line at the value that matters. full: the least the track is worth.
const Gauge = ({ name, value, text, mark, full, tone, caption }: { name: string; value: number | null; text: ReactNode; mark: number; full: number; tone?: 'loss' | 'gain'; caption?: ReactNode }) => {
  const scale = barScale([value, full]);
  return (
    <div className="dd-gauge">
      <p><b>{name}</b><span className="dd-now">{value === null ? NA : text}</span></p>
      <Track bar={scale.bars[0]} zero={scale.zero} mark={scale.at(mark)} tone={tone} />
      {caption && <p className="st-sub">{caption}</p>}
    </div>
  );
};

const DebtPhone = ({ stress: s }: { stress: CompanyDeepDive['stress'] }) => {
  const debt = s.netDebtToEbitda;
  const cover = s.interestCoverage.value;
  return (
    <>
      <Gauge name="Net debt / EBITDA" value={debt} text={debt !== null && (debt < 0 ? 'Net cash' : `${plain(debt, 2)}×`)} mark={0} full={4} tone={debt !== null && debt < 0 ? 'gain' : undefined}
        caption={debt !== null && debt < 0 ? 'More cash than debt. The line is at zero net debt.' : 'The line is at zero net debt.'} />
      <Gauge name="Interest coverage" value={cover} text={cover !== null && `${plain(cover)}×`} mark={1} full={4} tone={cover !== null && cover < 0 ? 'loss' : undefined}
        caption={`Below 1×, operating income does not cover interest.${cover !== null && s.interestCoverage.asOf ? ` Year to ${fullDate(s.interestCoverage.asOf)}.` : ''}`} />
      <Gauge name="Quick ratio" value={s.quickRatio} text={s.quickRatio !== null && plain(s.quickRatio, 2)} mark={1} full={2}
        caption="Cash and receivables / short-term debts. The line is at 1×." />
    </>
  );
};

const PAST_NOTE = "Past readings are Yahoo Finance's own, up to four or five years back depending on the company. Low against its past does not mean cheap.";

const BandsPhone = ({ bands }: { bands: CompanyDeepDive['bands'] }) => {
  if (!bands.pe && !bands.evEbitda) return <p className="st-sub">Not enough history to compare P/E and EV / EBITDA.</p>;
  return (
    <>
      {bands.pe && <Band current name="P/E" band={bands.pe} />}
      {bands.evEbitda && <Band current name="EV / EBITDA" band={bands.evEbitda} />}
      <Missing names={[...(bands.pe ? [] : ['P/E history']), ...(bands.evEbitda ? [] : ['EV / EBITDA history'])]} />
      <More summary="About these readings"><p className="st-note">{PAST_NOTE}</p></More>
    </>
  );
};

const Company = ({ data, fit, phone }: { data: CompanyDeepDive; fit: ReactNode; phone: boolean }) => {
  const { efficiency: e, growth: g, stress: s, margins, bands } = data;
  const bySource: [string, GrowthRate][] = [['Revenue', g.revenue], ['Earnings per share', g.eps], ['Free cash flow', g.fcf]];
  const five = any(bySource.map(([, r]) => r.y5));
  const three = any(bySource.map(([, r]) => r.y3));
  const cover = s.interestCoverage;
  const fiveNote = `${five ? 'Five-year figures from Finnhub.' : 'Five-year growth is not available: the source gives four years of accounts.'} Growth from or to a loss has no yearly rate.`;
  const cell = phone ? tinted : (n: number | null) => percent(n, true);
  const OWNERSHIP = 'Institutional and insider ownership, short interest and days to cover are not available: no source open to ODYXS gives them.';
  const SOURCE = 'Accounts from Yahoo Finance; the figures are worked out from them. n/a means no source gives the figure, or it would mix two currencies or periods.';
  return (
    <>
      <Section title="Capital efficiency and cash quality" note={data.yearEnd && `12 months to ${fullDate(data.yearEnd)}`}>
        {phone ? <EfficiencyPhone e={e} /> : (
          <>
            <dl className="fin-grid">
              <Figure name="ROIC" sub="after tax, on capital invested">{percent(e.roic)}</Figure>
              <Figure name="FCF yield" sub="of market cap">{percent(e.fcfYield)}</Figure>
              <Figure name="FCF conversion" sub="of net income">{percent(e.fcfConversion)}</Figure>
              <Figure name="CapEx" sub="of revenue">{percent(e.capex)}</Figure>
              <Figure name="Stock-based pay" sub="of revenue">{percent(e.sbc)}</Figure>
              <Figure name="Share count" sub={e.shareChange === null ? 'on a year before' : e.shareChange < -0.05 ? 'on a year before: net buybacks' : e.shareChange > 0.05 ? 'on a year before: dilution' : 'on a year before: stable'}>{percent(e.shareChange, true)}</Figure>
            </dl>
            <p className="st-note">FCF is free cash flow: cash from operations less CapEx, the money put into equipment and buildings.</p>
          </>
        )}
      </Section>

      {(three || five || margins.length > 0) && (
        <Section title="Growth over several years" note={three && g.from && g.to && `${fullDate(g.from)} to ${fullDate(g.to)}`}>
          {(three || five) && <Table corner="Yearly growth" heads={['3 years, a year', ...(five ? ['5 years, a year'] : [])]} rows={bySource.map(([name, r]) => [name, cell(r.y3), ...(five ? [cell(r.y5)] : [])])} />}
          {margins.length > 1 && (phone ? <MarginsPhone margins={margins} /> : <Table corner="Margin" heads={margins.map((m) => year(m.end))} rows={[['Gross margin', ...margins.map((m) => percent(m.gross))], ['Operating margin', ...margins.map((m) => percent(m.operating))], ['FCF margin', ...margins.map((m) => percent(m.fcf))]]} />)}
          {phone ? <More summary="About these figures"><p className="st-note">{fiveNote}</p></More> : <p className="st-note">{fiveNote}</p>}
        </Section>
      )}

      <Section title="Debt and safety" note={data.sheetEnd && `At ${fullDate(data.sheetEnd)}`}>
        {phone ? <DebtPhone stress={s} /> : (
          <>
            <dl className="fin-grid">
              <Figure name="Net debt / EBITDA" sub={s.netDebtToEbitda !== null && s.netDebtToEbitda < 0 && 'more cash than debt'}>{s.netDebtToEbitda === null ? NA : s.netDebtToEbitda < 0 ? 'Net cash' : plain(s.netDebtToEbitda, 2)}</Figure>
              <Figure name="Interest coverage" sub={cover.value !== null && (cover.asOf ? `year to ${fullDate(cover.asOf)}` : 'operating income / interest')}>{cover.value === null ? NA : `${plain(cover.value)}×`}</Figure>
              <Figure name="Quick ratio" sub={s.quickRatio !== null && 'cash and receivables / short-term debts'}>{s.quickRatio === null ? NA : plain(s.quickRatio, 2)}</Figure>
            </dl>
            <p className="st-note">{OWNERSHIP}</p>
          </>
        )}
      </Section>

      <Section title="Valuation against its own past">
        {phone ? <BandsPhone bands={bands} /> : (
          <>
            <div className="dd-bands"><Band name="P/E" band={bands.pe} /><Band name="EV / EBITDA" band={bands.evEbitda} /></div>
            <p className="st-note">{PAST_NOTE}</p>
          </>
        )}
      </Section>

      <Implied implied={data.implied} past={g.fcf.y3} currency={data.listing} phone={phone} />
      {fit}
      {phone ? (
        <div>
          <More summary="Sources and gaps"><p className="st-note">{SOURCE}</p><p className="st-note">{OWNERSHIP}</p></More>
          <p className="st-note">For information only, not financial advice.</p>
        </div>
      ) : <p className="st-note">{SOURCE} For information only, not financial advice.</p>}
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

export const DeepDiveView = ({ data, fit, phone = false }: { data: DeepDiveResponse; fit?: ReactNode; phone?: boolean }) => (data.kind === 'fund' ? <Fund data={data} fit={fit} /> : <Company data={data} fit={fit} phone={phone} />);

export const DeepDive = ({ ticker }: { ticker: string }) => {
  const { data, failed, retry } = useDeepDive(ticker);
  const phone = usePhone();
  if (data) return <DeepDiveView data={data} phone={phone} fit={<PortfolioFit data={data} />} />;
  if (failed) return <div className="st-empty fin-none"><p role="alert">These figures could not be loaded.</p><Pill size="compact" onClick={retry}>Try again</Pill></div>;
  return <div className="fin-skel" role="status" aria-label="Loading the figures">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="dash-bone" aria-hidden="true" />)}</div>;
};
