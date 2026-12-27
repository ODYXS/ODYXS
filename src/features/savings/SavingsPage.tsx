// /savings: a compound-growth calculator. Pure client side (the only call is the PEA fund prices): inputs in, projection out, recalculated on every change.
// Two account types: Standard (plain compound growth) and PEA (whole-share simulation in euros, lib/pea.ts).
// While an input is invalid the last valid result stays on screen, marked "paused", never NaN. "Save as my personal plan" carries the figures
// to My Plan on the dashboard (through sign-in when needed); nothing is saved there until the visitor confirms.
import { useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatedNumber } from '../../components/AnimatedNumber';
import { GlassCard } from '../../components/GlassCard';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import { PopoverHelp } from '../../components/Popover';
import { StickySummary } from '../../components/StickySummary';
import { project, validateInputs } from '../../lib/compound';
import type { ProjectParams, Projection } from '../../lib/compound';
import { parsePrice, PEA_CEILING, simulatePea } from '../../lib/pea';
import type { PeaProjection } from '../../lib/pea';
import '../../theme/dashboard.css';
import '../../theme/savings.css';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Money, SignedMoney } from '../dashboard/Signed';
import { saveHandoff } from '../plan/planForm';
import { EuroOnly } from './EuroOnly';
import { tickerOf } from './peaFunds';
import { ceilingLine, eur, firstBuyLine } from './peaText';
import { SavingsChart } from './SavingsChart';
import { SavingsInputs } from './SavingsInputs';
import { DEFAULT_DRAFT, indexName } from './presets';
import type { Draft } from './presets';
import { usePeaPrices } from './usePeaPrices';
import { YearTable } from './YearTable';

const FREQUENCY_WORD = { monthly: 'monthly', quarterly: 'quarterly', annually: 'annual' } as const;

// the last valid inputs and what they produced
type Good = { params: ProjectParams; pea: boolean; fractions: boolean; name: string; label: string; result: Projection | PeaProjection };

const View = ({ draft, setDraft }: { draft: Draft; setDraft: (patch: Partial<Draft>) => void }) => {
  const [showTable, setShowTable] = useState(false);
  const [showShares, setShowShares] = useState(false); // PEA: shares and cash are behind "Details"
  const { format, currency } = useCurrency();
  const navigate = useNavigate();
  const [blocked, setBlocked] = useState(false); // the browser refused to keep the figures
  const pea = draft.account === 'pea';
  const { funds, status } = usePeaPrices(pea);
  const fund = funds.find((f) => f.symbol === draft.asset);

  const { initial, monthly, years, annualReturnPct, frequency } = draft;
  const checked = useMemo(() => validateInputs({ initial, monthly, years, annualReturnPct, frequency }), [initial, monthly, years, annualReturnPct, frequency]);
  const price = !pea ? 0 : fund ? fund.price : parsePrice(draft.customPrice);
  const priceBad = pea && !(price > 0);
  const errors = { ...(checked.ok ? {} : checked.errors), ...(priceBad && { price: 'Enter a price above 0 and up to 10,000,000.' }) };
  const ok = checked.ok && !priceBad;

  const label = fund ? tickerOf(fund.symbol) : 'this fund';
  const name = pea ? (fund ? `${label} (PEA)` : 'PEA') : indexName(draft);
  const { fractions } = draft;
  // rebuilt only when an input really changes, so the chart and tiles keep a stable result (their morph runs once per change)
  const fresh = useMemo<Good | null>(() => {
    if (!checked.ok || priceBad) return null;
    const result = pea ? simulatePea({ ...checked.value, price, fractions }) : project(checked.value);
    return { params: checked.value, pea, fractions, name, label, result };
  }, [checked, priceBad, pea, price, fractions, name, label]);
  const lastGood = useRef<Good | null>(null); // the DEFAULT_DRAFT is valid, so this is set before the first paint
  if (fresh) lastGood.current = fresh;
  const good = lastGood.current;
  if (!good) return null;
  const { params, result } = good;
  const peaResult = 'shares' in result ? result : null;

  const share = result.finalValue > 0 ? (result.totalGrowth / result.finalValue) * 100 : null;
  // the longest result figure (growth also carries a sign and an arrow), so the tiles can size their type to fit it
  const chars = Math.max(format(result.finalValue).length, format(result.totalContributed).length, format(Math.abs(result.totalGrowth)).length + 2);
  const notes = peaResult ? [firstBuyLine(peaResult, params.monthly, good.label, eur), ceilingLine(peaResult, PEA_CEILING, eur)].filter(Boolean) : [];

  const keep = () => {
    if (!saveHandoff({ currency, initial: params.initial, monthly: params.monthly, years: params.years, rate: params.annualReturnPct })) return setBlocked(true);
    void navigate('/dashboard?tab=plan', { viewTransition: true });
  };

  return (
    <div className="dash sv">
      <GlassCard
        display={<><b>Savings</b> <span className="lite">calculator</span></>}
        lede={
          <>
            Illustrative projection, not a forecast or advice.{' '}
            <PopoverHelp label="About this projection" title="About this projection">
              <p>See how regular saving and compound growth could add up over time. Change any figure and the result updates at once.</p>
              <p className="po-note">Real returns vary and are not guaranteed. Fees, taxes and inflation are not included.</p>
            </PopoverHelp>
          </>
        }
      />

      <div className="sv-cols">
        <SavingsInputs draft={draft} errors={errors} onChange={setDraft} funds={funds} priceStatus={status}
          summary={<StickySummary label={ok ? `In ${params.years} ${params.years === 1 ? 'year' : 'years'}` : 'Paused: fix the highlighted fields'} main={format(result.finalValue)} sub={`${format(result.totalContributed)} put in`} />} />

        <section className="glass-card lg dash-card sv-results" aria-labelledby="sv-res-title" data-paused={ok ? undefined : ''} style={{ '--chars': chars } as CSSProperties}>
          <div className="dash-sec-head">
            <h2 id="sv-res-title" className="dash-h">{good.name} projection</h2>
            <span role="status">{!ok && <span className="dash-badge">Paused: fix the highlighted fields</span>}</span>
          </div>
          <p className="dash-muted sv-sub">
            {params.years} years, {FREQUENCY_WORD[params.frequency]} compounding, {params.annualReturnPct}% a year as an assumption.
            {good.pea && (good.fractions ? ' Fractions of a share allowed.' : ' Whole shares only.')}
          </p>

          <dl className="sv-stats">
            <div>
              <dt>Final projected value</dt>
              <dd className="sv-num"><Money amount={result.finalValue} /></dd>
            </div>
            <div>
              <dt>Total contributed</dt>
              <dd className="sv-num"><Money amount={result.totalContributed} /></dd>
            </div>
            <div>
              <dt>Total growth</dt>
              <dd className="sv-num"><SignedMoney amount={result.totalGrowth} animated /></dd>
              {share !== null && <dd className="dash-muted"><AnimatedNumber value={share} decimals={1} suffix="%" /> of the final value</dd>}
            </div>
          </dl>

          <div className="sv-keep">
            <Pill variant="primary" disabled={!ok} onClick={keep}>Save as my personal plan</Pill>
            <PopoverHelp label="What saving as a plan does" title="Save as my personal plan">
              <p>Opens My Plan with these figures filled in. You check them and confirm before anything is saved.</p>
            </PopoverHelp>
            {blocked && <p className="dash-err" role="alert">Your browser blocks storage, so these figures cannot be carried over.</p>}
          </div>

          {peaResult && (
            <div className="sv-pea">
              <div role="status">{notes.map((n) => <p key={n} className="dash-muted">{n}</p>)}</div>
              <button type="button" className={`hold-more${showShares ? ' open' : ''}`} aria-expanded={showShares} aria-controls="sv-shares" onClick={() => setShowShares((s) => !s)}>
                Details<span className="sr"> of the shares and cash</span><Icon name="chevronRight" />
              </button>
              <dl id="sv-shares" className="sv-facts" hidden={!showShares}>
                <div><dt>Shares held</dt><dd><AnimatedNumber value={peaResult.shares} decimals={good.fractions ? 2 : 0} /></dd></div>
                <div><dt>Cash not invested</dt><dd><Money amount={peaResult.cash} /></dd></div>
              </dl>
            </div>
          )}

          <section className="sv-panel" aria-labelledby="sv-chart-title">
            <h3 id="sv-chart-title" className="dash-h">Year by year</h3>
            <SavingsChart rows={result.years} name={good.name} />
            <div>
              <Pill variant="ghost" size="compact" className="pill-flush" aria-expanded={showTable} aria-controls="sv-table" onClick={() => setShowTable((s) => !s)}>
                {showTable ? 'Hide data table' : 'Show data table'}
              </Pill>
            </div>
          </section>
        </section>
      </div>

      {/* outside the two cards so a long table never stretches them apart */}
      {showTable && (
        <section className="glass-card lg dash-card" aria-label="Year by year data">
          <YearTable id="sv-table" rows={result.years} />
        </section>
      )}
    </div>
  );
};

// the draft lives here, outside EuroOnly, so a PEA (always euro) shows EUR everywhere below without touching the saved currency
export const SavingsPage = () => {
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  return (
    <EuroOnly active={draft.account === 'pea'}>
      <View draft={draft} setDraft={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
    </EuroOnly>
  );
};
