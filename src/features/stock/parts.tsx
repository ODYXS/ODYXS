// What the second and third tabs draw their figures with: bars on a shared scale, label/value rows and tiles, one line for what is missing and
// one disclosure for the explanations. Styles in theme/financials.css.
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { barScale } from './barScale';
import type { Bar } from './barScale';

export const NA = <span className="fin-na">n/a</span>;

// The bar repeats a figure written next to it, so it is hidden from screen readers. mark: a 1px line at that place (zero, a reference value).
export const Track = ({ as: As = 'span', bar, zero, mark, tone = bar?.negative ? 'loss' : undefined }: { as?: 'span' | 'dd'; bar: Bar; zero: number; mark?: number; tone?: 'loss' | 'gain' }) => (
  <As className="fin-track fin-scale" aria-hidden="true">
    {bar && bar.width > 0 && <i className={tone} style={bar.negative ? { right: `${100 - zero}%`, width: `${bar.width}%` } : { left: `${zero}%`, width: `${bar.width}%` }} />}
    {mark !== undefined && <b style={{ left: `min(${mark}%, calc(100% - 1px))` }} />}
    {/* a negative bar needs its zero line even when the mark is a reference elsewhere */}
    {bar?.negative && mark !== zero && <b style={{ left: `${zero}%` }} />}
  </As>
);

export type BarRow = readonly [name: string, value: number | null, caption?: string];

// name, a bar, the figure. stack: the name and the figure on one line, the bar under them at full width (phones).
export const BarList = ({ rows, text, full, stack = false }: { rows: readonly BarRow[]; text: (n: number) => string; full?: number; stack?: boolean }) => {
  const { zero, bars } = barScale(rows.map((r) => r[1]), full);
  const diverging = rows.some((r) => (r[1] ?? 0) < 0);
  return (
    <dl className={stack ? 'fin-bars fin-stack' : 'fin-bars'}>
      {rows.map(([name, value, caption], i) => (
        <div key={name}>
          <dt>{name}{caption && <span className="st-sub">{caption}</span>}</dt>
          <Track as="dd" bar={bars[i]} zero={zero} mark={diverging ? zero : undefined} />
          <dd className={value !== null && value < 0 ? 'fin-neg' : undefined}>{value === null ? NA : text(value)}</dd>
        </div>
      ))}
    </dl>
  );
};

export type Fact = { name: string; value: ReactNode; caption?: ReactNode };

// label left, value right (tiles: label over a large value)
export const Facts = ({ rows, kind = 'rows' }: { rows: readonly Fact[]; kind?: 'rows' | 'two' | 'tiles' }) => (
  <dl className={kind === 'tiles' ? 'fin-tiles' : kind === 'two' ? 'fin-rows fin-two' : 'fin-rows'}>
    {rows.map((f) => (
      <div key={f.name}>
        <dt>{f.name}{kind !== 'tiles' && f.caption && <span className="st-sub">{f.caption}</span>}</dt>
        <dd>{f.value}{kind === 'tiles' && f.caption && <span className="st-sub">{f.caption}</span>}</dd>
      </div>
    ))}
  </dl>
);

export const Missing = ({ names }: { names: readonly string[] }) => (names.length > 0 ? <p className="st-sub">Not available: {names.join(', ')}</p> : null);

export const More = ({ summary, children }: { summary: string; children: ReactNode }) => (
  <details className="fin-more">
    <summary>{summary}<Icon name="chevronRight" /></summary>
    <div>{children}</div>
  </details>
);
