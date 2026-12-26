// The read-only preview next to the sign-in block: a made-up portfolio from fixed numbers. No API call, no Supabase, nothing saved.
import { LineChart } from '../../components/charts/LineChart';
import type { LineSeries } from '../../components/charts/LineChart';
import { formatMoney, formatPct } from '../../lib/currency';
import '../../theme/dashboard.css';
import { toLinePoints } from '../dashboard/evolutionMath';

const HOLDINGS = [
  { name: 'World index fund', value: 6420, cost: 5800 },
  { name: 'Technology company', value: 2310, cost: 1900 },
  { name: 'Consumer company', value: 1180, cost: 1300 },
];
const VALUE = HOLDINGS.reduce((s, h) => s + h.value, 0);
const COST = HOLDINGS.reduce((s, h) => s + h.cost, 0);
const GAIN = VALUE - COST;
// month ends; the last point is the value and cost of the holdings above
const POINTS = [7900, 8150, 8020, 8480, 8390, 8760, 9120, 9010, 9380, 9560, 9740, VALUE].map((value, i) => ({
  t: new Date(Date.UTC(2026, i + 1, 0)).toISOString().slice(0, 10),
  value,
  invested: i < 6 ? 7800 : COST,
}));
const SERIES: LineSeries[] = [
  { key: 'value', label: 'Portfolio value', area: true },
  { key: 'invested', label: 'Total invested', color: 'var(--muted)', dashed: true },
];

const money = (n: number) => formatMoney(n, 'EUR');

export const SamplePreview = () => (
  <section className="glass-card lg dash-card gate-preview" aria-labelledby="sample-title">
    <p className="dash-badge gate-badge">Sample portfolio — Sign in with Google to track yours</p>
    <h2 id="sample-title" className="sr">Sample portfolio preview</h2>
    <dl className="gate-stats">
      <div><dt className="dash-k">Net worth</dt><dd>{money(VALUE)}</dd></div>
      <div><dt className="dash-k">Invested</dt><dd>{money(COST)}</dd></div>
      <div><dt className="dash-k">Unrealised gain</dt><dd>+{money(GAIN)} ({formatPct((GAIN / COST) * 100)})</dd></div>
    </dl>
    <LineChart data={toLinePoints(POINTS)} series={SERIES} label="Sample portfolio value and amount invested" height={200} formatValue={money} />
    <ul className="gate-rows">
      {HOLDINGS.map((h) => (
        <li key={h.name}>
          <span>{h.name}</span>
          <span>{money(h.value)}</span>
          <span className="dash-muted">{formatPct(((h.value - h.cost) / h.cost) * 100)}</span>
        </li>
      ))}
    </ul>
  </section>
);
