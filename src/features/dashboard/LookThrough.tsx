// The "ETF look-through" view of the Composition card. Loaded the first time it is chosen, with the fund table. Percentages only: no amount is
// shown, and only tickers go to the server (names, sectors, head offices). On phones the method, the fund sources and the currency note fold
// into "How this is calculated"; what is missing stays in sight.
import { useMemo } from 'react';
import { FUNDS } from '../../../functions/_lib/funds';
import { Icon } from '../../components/icons';
import { usePhone } from '../../components/usePhone';
import '../../theme/lookthrough.css';
import { useCompanyInfo } from './data/useNames';
import { fullDate } from './evolutionMath';
import type { Holding } from './holdingsMath';
import { lookInside, REST } from './lookThroughMath';
import type { Slice } from './lookThroughMath';
import type { Kind } from './riskMath';

const pct = (n: number) => (n > 0 && n < 0.1 ? 'under 0.1%' : `${n.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);

// each bar repeats the figure next to it, scaled to the largest named row; the rest has none
const List = ({ title, rows }: { title: string; rows: (Slice & { note?: string })[] }) => {
  const max = Math.max(0, ...rows.filter((r) => r.name !== REST).map((r) => r.pct)) || 1;
  return (
    <div className="lt-col">
      <h3>{title}</h3>
      <ul>
        {rows.map((r) => (
          <li key={r.name} className={r.name === REST ? 'lt-rest' : undefined}>
            <span>{r.name}{r.note && <small>{r.note}</small>}</span>
            <b>{pct(r.pct)}</b>
            {r.name !== REST && <i aria-hidden="true"><i style={{ width: `${(r.pct / max) * 100}%` }} /></i>}
          </li>
        ))}
      </ul>
    </div>
  );
};

// currencyNote: phones only, the card's "other currencies are converted" line, to sit with the method
export default function LookThrough({ holdings, kinds, currencyNote }: { holdings: Holding[]; kinds: Record<string, Kind>; currencyNote?: string }) {
  const phone = usePhone();
  const { names, sectors, countries, pending } = useCompanyInfo(holdings.map((h) => h.ticker));
  const data = useMemo(() => lookInside({ holdings, kinds, funds: FUNDS, names, sectors, countries }), [holdings, kinds, names, sectors, countries]);
  if (holdings.length === 0) return <p className="dash-empty-line">No live prices yet</p>;
  const companies = data.companies.map((c) => ({ name: c.name, pct: c.pct, note: c.direct > 0 && c.inFunds > 0 ? `${pct(c.direct)} direct, ${pct(c.inFunds)} in funds` : c.inFunds > 0 ? 'in funds' : 'direct' }));
  const method = (
    <>
      Companies are known for {pct(data.named)} of it: a fund counts only its ten largest holdings, so a company can weigh more than shown. Alphabet's A and C shares are one line.
      {' '}Geography is where a company has its head office (a euro-area listing counts as Europe when that is not known); for an index fund, the US share of its index.
      {data.looked.includes('QQQ') && ' Invesco classifies sectors by ICB, a little wider for technology.'}
    </>
  );
  const sources = data.looked.length > 0 && (
    <p className="dash-note-sm">
      Fund data: {data.looked.map((t) => `${t}, ${FUNDS[t].issuer}, ${FUNDS[t].ofIndex ? 'index weights of' : 'holdings of'} ${fullDate(FUNDS[t].holdings.asOf)}${FUNDS[t].sectors ? '' : ' (no sectors published)'}`).join('; ')}. Informational, not advice.
    </p>
  );
  return (
    <>
      {pending.size > 0 && <p className="dash-note-sm" role="status">Loading names and sectors...</p>}
      <div className="lt-grid">
        <List title="Top underlying companies" rows={[...companies, data.companiesRest]} />
        <List title="Sectors" rows={data.sectors} />
        <List title="Geography" rows={data.regions} />
      </div>
      {phone ? (
        <>
          <p className="dash-note-sm">Percent of your priced holdings.</p>
          {data.unknown.length > 0 && <p className="dash-note-sm">Not looked through, no fund data: {data.unknown.join(', ')} ({pct(data.unknownPct)}).</p>}
          {data.looked.length === 0 && <p className="dash-note-sm">No fund data: showing your own companies.</p>}
          <details className="lt-notes">
            <summary>How this is calculated<Icon name="chevronRight" className="lt-chevron" /></summary>
            <div className="lt-notes-body">
              <p className="dash-note-sm">{method}</p>
              {currencyNote && <p className="dash-note-sm">{currencyNote}</p>}
              {sources}
            </div>
          </details>
        </>
      ) : (
        <>
          <p className="dash-note-sm">Percent of your priced holdings. {method}</p>
          {data.unknown.length > 0 && <p className="dash-note-sm">Not looked through, no fund data: {data.unknown.join(', ')} ({pct(data.unknownPct)} of your holdings).</p>}
          {sources}
          {data.looked.length === 0 && <p className="dash-note-sm">No fund with data is held, so this shows your own companies.</p>}
        </>
      )}
    </>
  );
}
