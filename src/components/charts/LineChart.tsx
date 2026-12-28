// A generic line chart in plain SVG, drawn in real pixels (the plot is measured, so text stays crisp at 360px). Lines draw in once when first scrolled into
// view (stroke-dashoffset on a pathLength of 1; dashed lines and the area wipe in with clip-path). When data, the value scale or a hidden series change,
// the shapes MORPH: one requestAnimationFrame loop eases the numbers and writes `d` and positions straight to the DOM, so React does not re-render per frame.
// The crosshair, dots and tooltip glide to the active point. Mouse scrubs on hover, touch and pen drag with pointer capture, the plot is one slider for the keyboard.
// Accessible by figure label, a hidden summary and a hidden data table; the SVG and tooltip are aria-hidden. Reduced motion: everything jumps, nothing pulses.
// A point may leave a series out (history next to a projection): that series has a gap there, never a zero.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent } from 'react';
import './lineChart.css';
import { curvePath, easeOutCubic, flattenValues, lerp, lerpValues, nearestIndex, niceTicks, stepIndex, stepPath, thinLabels, valueAt } from './chartMath';
import type { Curve, Pt } from './chartMath';

export type LinePoint = { key: string | number; label: string; axisLabel?: string; values: Record<string, number> };
export type LineSeries = { key: string; label: string; color?: string; dashed?: boolean | 'dot'; area?: boolean; step?: boolean; band?: string }; // step: jumps straight at a point where it changes. band: a faint line around the series with that key, shown and hidden with it, without a legend entry, a dot or a tooltip row (tipExtra says it)

export type LineChartProps = {
  data: readonly LinePoint[];
  series: readonly LineSeries[];
  label: string; // names the figure
  unit?: string; // read out in the summary ("Values in EUR") and added to the default value format
  height?: number; // px; the minimum height when fill is set
  fill?: boolean; // grow to the height the parent gives (a flex column)
  formatValue?: (value: number, seriesKey: string) => string;
  formatTick?: (value: number) => string; // compact, for the value axis
  hiddenSeries?: readonly string[];
  defaultHiddenSeries?: readonly string[];
  onHiddenSeriesChange?: (keys: string[]) => void;
  onActiveChange?: (index: number | null, datum: LinePoint | null) => void; // null at rest
  loading?: boolean;
  emptyLabel?: string;
  legend?: boolean;
  categoryLabel?: string; // header of the first column of the hidden data table
  curve?: Curve;
  zeroBase?: boolean; // the value axis always includes 0 (default: fit the data)
  tipExtra?: (datum: LinePoint) => { label: string; value: string } | null; // one derived figure under the series rows, also read out
};

type Frame = { values: number[][]; vis: number[]; lo: number; hi: number };
type Target = Frame & { ticks: number[] };

const M = { top: 12, right: 12, bottom: 28, left: 48 }; // the left gutter is fixed so tick labels never move the plot
const MORPH_MS = 400;
const DRAW_MS = 900;
const GLIDE_TAU = 55; // ms: how quickly the crosshair and tooltip catch up with the active point
const TIP_GAP = 14;
const PALETTE = ['var(--accent)', 'var(--muted)', 'color-mix(in oklab, var(--ink) 72%, transparent)', 'color-mix(in oklab, var(--accent) 50%, var(--ink))'];

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = () => getComputedStyle(document.documentElement).getPropertyValue('--ease').trim() || 'cubic-bezier(.22,1,.36,1)';
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

const lerpFrame = (a: Frame, b: Frame, t: number): Frame => ({
  values: b.values.map((v, i) => lerpValues(a.values[i] ?? v, v, t)),
  vis: b.vis.map((v, i) => lerp(a.vis[i] ?? v, v, t)),
  lo: lerp(a.lo, b.lo, t),
  hi: lerp(a.hi, b.hi, t),
});
const sameNums = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const dashAttr = (dashed: LineSeries['dashed']) => (dashed === 'dot' ? 'dot' : dashed ? '' : undefined);
const sameTarget = (a: Target, b: Target) => a.lo === b.lo && a.hi === b.hi && sameNums(a.vis, b.vis) && a.values.length === b.values.length && a.values.every((v, i) => sameNums(v, b.values[i]));

type Els = {
  groups: (SVGGElement | null)[];
  lines: (SVGPathElement | null)[];
  areas: (SVGPathElement | null)[];
  dots: (SVGCircleElement | null)[];
  cursor: SVGLineElement | null;
  tip: HTMLDivElement | null;
  ticks: Map<number, SVGGElement>;
};

export const LineChart = ({
  data, series, label, unit, height = 220, fill = false, formatValue, formatTick, hiddenSeries, defaultHiddenSeries, onHiddenSeriesChange, onActiveChange,
  loading = false, emptyLabel = 'No data for this range', legend = true, categoryLabel = 'Date', curve = 'smooth', zeroBase = false, tipExtra,
}: LineChartProps) => {
  const uid = useId().replace(/:/g, '');
  const root = useRef<HTMLElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hiddenState, setHiddenState] = useState<readonly string[]>(defaultHiddenSeries ?? []);
  const [active, setActive] = useState<number | null>(null);
  const [phase, setPhase] = useState<'wait' | 'run' | 'done'>(() => (reduced() ? 'done' : 'wait'));
  const [ghost, setGhost] = useState<number[]>([]); // ticks that left the axis, fading out while the others slide

  const hidden = hiddenSeries ?? hiddenState;
  const hiddenKey = hidden.join('|');
  const n = data.length;
  const last = Math.max(n - 1, 0);
  const hasData = n > 0 && series.length > 0;
  const { w, h } = size;
  const plotW = Math.max(w - M.left - M.right, 1);
  const plotH = Math.max(h - M.top - M.bottom, 1);
  const activeIdx = active === null ? null : Math.min(active, last);
  const at = activeIdx ?? last;
  const point = data[at];

  const fmt = (v: number, key: string) => (formatValue ? formatValue(v, key) : `${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`);
  const fmtTick = formatTick ?? ((v: number) => compact.format(v));
  const colorOf = (i: number) => series[i].color ?? PALETTE[i % PALETTE.length];
  const shownSeries = series.filter((s) => !s.band && !hidden.includes(s.key));

  // the value targets: what the chart is heading to (the drawn frame eases there)
  const target = useMemo<Target>(() => {
    const values = series.map((s) => data.map((d) => d.values[s.key] ?? NaN));
    const vis = series.map((s) => (hidden.includes(s.band ?? s.key) ? 0 : 1));
    const live = values.filter((_, i) => vis[i] === 1);
    const pool = (live.length ? live : values).flat().filter(Number.isFinite);
    const lo = pool.length ? Math.min(...pool, ...(zeroBase ? [0] : [])) : 0;
    const hi = pool.length ? Math.max(...pool, ...(zeroBase ? [0] : [])) : 1;
    const ticks = niceTicks(lo, hi);
    return { values, vis, lo: ticks[0], hi: ticks[ticks.length - 1], ticks };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hiddenKey stands for hidden
  }, [data, series, hiddenKey, zeroBase]);
  const ticksKey = target.ticks.join('|');

  const els = useRef<Els>({ groups: [], lines: [], areas: [], dots: [], cursor: null, tip: null, ticks: new Map() });
  const disp = useRef<Frame | null>(null);
  const lastTarget = useRef<Target | null>(null);
  const anim = useRef<{ from: Frame; to: Frame; t0: number } | null>(null);
  const cur = useRef({ x: 0, to: 0, flip: 0, flipTo: 0, t: 0 }); // the cursor in fractional point index; flip: tooltip on the left of the cursor (0..1)
  const tipW = useRef(0);
  const raf = useRef(0);
  const steps = series.map((s) => s.step);
  const model = useRef({ w, plotW, plotH, curve, n, steps });
  model.current = { w, plotW, plotH, curve, n, steps }; // the loop reads this, not its own stale closure
  const lastActive = useRef(0);
  if (activeIdx !== null) lastActive.current = activeIdx;
  const shown = Math.min(activeIdx ?? lastActive.current, last);

  const X = (i: number, len: number) => (len > 1 ? M.left + (i / (len - 1)) * model.current.plotW : M.left + model.current.plotW / 2);

  const flipFor = (idx: number) => (X(idx, model.current.n || 1) + TIP_GAP + tipW.current > model.current.w - 4 ? 1 : 0);

  const paint = () => {
    const d = disp.current;
    const m = model.current;
    if (!d || !m.w) return;
    const e = els.current;
    const Y = (v: number) => M.top + m.plotH - ((v - d.lo) / (d.hi - d.lo || 1)) * m.plotH;
    const c = cur.current;
    const base = Y(d.lo);
    d.values.forEach((vals, s) => {
      const flat = flattenValues(vals, d.lo, d.vis[s]);
      const pts = flat.map((v, i): Pt => [X(i, flat.length), Y(v)]).filter((pt) => Number.isFinite(pt[1]));
      const line = m.steps[s] ? stepPath(pts) : curvePath(pts, m.curve);
      e.lines[s]?.setAttribute('d', line);
      e.areas[s]?.setAttribute('d', pts.length > 1 ? `${line}L${pts[pts.length - 1][0]},${base}L${pts[0][0]},${base}Z` : '');
      const g = e.groups[s];
      if (g) g.style.opacity = String(d.vis[s]);
      const dot = e.dots[s];
      if (dot) {
        const v = valueAt(flat, c.x);
        dot.setAttribute('cx', String(X(c.x, flat.length)));
        if (Number.isFinite(v)) dot.setAttribute('cy', String(Y(v)));
        dot.style.opacity = String(Number.isFinite(v) ? d.vis[s] : 0);
      }
    });
    e.ticks.forEach((g, t) => g.setAttribute('transform', `translate(0 ${Y(t)})`));
    const cx = X(c.x, d.values[0]?.length ?? 1);
    e.cursor?.setAttribute('x1', String(cx));
    e.cursor?.setAttribute('x2', String(cx));
    if (e.tip) {
      const left = Math.max(0, Math.min(m.w - tipW.current, cx + TIP_GAP - c.flip * (tipW.current + 2 * TIP_GAP)));
      e.tip.style.transform = `translate(${left}px, ${M.top / 2}px)`;
    }
  };

  const frame = (now: number) => {
    raf.current = 0;
    let again = false;
    const a = anim.current;
    if (a) {
      const t = (now - a.t0) / MORPH_MS;
      disp.current = t >= 1 ? a.to : lerpFrame(a.from, a.to, easeOutCubic(t));
      if (t >= 1) anim.current = null;
      else again = true;
    }
    const c = cur.current;
    const k = 1 - Math.exp(-Math.min(now - c.t, 50) / GLIDE_TAU);
    c.t = now;
    c.flipTo = flipFor(c.to);
    c.x = Math.abs(c.to - c.x) > 0.002 ? c.x + (c.to - c.x) * k : c.to;
    c.flip = Math.abs(c.flipTo - c.flip) > 0.01 ? c.flip + (c.flipTo - c.flip) * k : c.flipTo;
    if (c.x !== c.to || c.flip !== c.flipTo) again = true;
    paint();
    if (again) raf.current = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (raf.current) return;
    cur.current.t = performance.now();
    raf.current = requestAnimationFrame(frame);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // measure the plot: the SVG is drawn at its real pixel size
  useLayoutEffect(() => {
    const el = plot.current;
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // the tooltip's width decides which side of the cursor it sits on
  useLayoutEffect(() => {
    tipW.current = els.current.tip?.offsetWidth ?? 0;
  }, [shown, hiddenKey, w, data]);

  // every render: a changed target starts a morph (or jumps), the cursor heads for the active point, then everything is painted
  useLayoutEffect(() => {
    const c = cur.current;
    const jump = reduced() || !model.current.w;
    if (!disp.current) {
      disp.current = target;
      lastTarget.current = target;
      c.x = c.to = at;
    } else if (lastTarget.current !== target && !sameTarget(lastTarget.current ?? target, target)) {
      const empty = disp.current.values.every((v) => v.length === 0);
      lastTarget.current = target;
      if (jump || empty) {
        disp.current = target;
        anim.current = null;
      } else {
        anim.current = { from: disp.current, to: target, t0: performance.now() };
        disp.current = lerpFrame(disp.current, target, 0);
        kick();
      }
    }
    if (c.to !== at) {
      c.to = at;
      if (jump) c.x = at;
      else kick();
    }
    if (jump) {
      c.x = c.to;
      c.flip = c.flipTo = flipFor(c.to);
    }
    paint();
  });

  // gridlines: the ones that stay slide (the frame moves them), new ones fade in, gone ones fade out as ghosts
  const prevTicks = useRef<number[] | null>(null);
  useLayoutEffect(() => {
    const prev = prevTicks.current;
    prevTicks.current = target.ticks;
    if (!prev || reduced()) return;
    target.ticks.filter((t) => !prev.includes(t)).forEach((t) => {
      const g = els.current.ticks.get(t);
      g?.getAnimations().forEach((x) => x.cancel());
      g?.animate({ opacity: [0, 1] }, { duration: MORPH_MS, easing: ease() });
    });
    const gone = prev.filter((t) => !target.ticks.includes(t));
    if (!gone.length) return;
    setGhost(gone);
    const timer = window.setTimeout(() => setGhost([]), MORPH_MS + 60);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ticksKey stands for target.ticks
  }, [ticksKey]);
  useLayoutEffect(() => {
    ghost.forEach((t) => els.current.ticks.get(t)?.animate({ opacity: [1, 0] }, { duration: MORPH_MS, easing: ease(), fill: 'forwards' }));
  }, [ghost]);

  // draw-in: wait until the chart is scrolled into view, once
  useEffect(() => {
    const el = root.current;
    if (phase !== 'wait' || !el || !hasData) return;
    if (!('IntersectionObserver' in window)) return setPhase('done');
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && setPhase('run'), { threshold: 0.3 });
    watch.observe(el);
    return () => watch.disconnect();
  }, [phase, hasData]);
  useLayoutEffect(() => {
    if (phase !== 'run') return;
    const e = els.current;
    const opts = { duration: DRAW_MS, easing: ease() };
    const wipe = { clipPath: ['inset(-8px 100% -8px -8px)', 'inset(-8px -8px -8px -8px)'] }; // the margin keeps the stroke of a flat line
    const runs = [
      ...e.lines.map((l) => l?.animate(wipe, opts)),
      ...e.areas.map((a) => a?.animate(wipe, opts)),
    ].filter((x): x is Animation => !!x);
    let live = true;
    Promise.allSettled(runs.map((r) => r.finished)).then(() => live && setPhase('done'));
    return () => {
      live = false;
      runs.forEach((r) => r.cancel());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the draw-in starts
  }, [phase]);

  // tell the parent which point is active (null at rest), never on mount
  const notify = useRef(onActiveChange);
  notify.current = onActiveChange;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    notify.current?.(activeIdx, activeIdx === null ? null : data[activeIdx] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the active point changes
  }, [activeIdx]);

  const pick = (e: PointerEvent<HTMLDivElement>) => setActive(nearestIndex(e.clientX - e.currentTarget.getBoundingClientRect().left, M.left, plotW, n));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      if (active !== null) e.preventDefault();
      return setActive(null);
    }
    const next = stepIndex(e.key, activeIdx ?? last, last);
    if (next === null) return;
    e.preventDefault();
    setActive(next);
  };
  const toggle = (key: string) => {
    const next = hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key];
    if (!hiddenSeries) setHiddenState(next);
    onHiddenSeriesChange?.(next);
  };

  const read = (d: LinePoint) => shownSeries.filter((s) => d.values[s.key] !== undefined).map((s) => `${s.label} ${fmt(d.values[s.key], s.key)}`).join(', ');
  const extra = point && tipExtra?.(point);
  const valueText = point ? `${point.label}: ${read(point)}${extra ? `, ${extra.label} ${extra.value}` : ''}` : label;
  const summary = hasData
    ? `${label}. ${n} points from ${data[0].label} to ${data[last].label}.${unit ? ` Values in ${unit}.` : ''} Latest, ${data[last].label}: ${read(data[last])}.`
    : `${label}. ${loading ? 'Loading.' : emptyLabel}`;
  // long labels (a date with its year) need more room between two ticks
  const labelChars = Math.max(0, ...data.map((d) => (d.axisLabel ?? d.label).length));
  const labelIdx = useMemo(() => thinLabels(n, plotW, Math.max(76, labelChars * 7 + 24)), [n, plotW, labelChars]);
  const ticks = [...target.ticks, ...ghost.filter((t) => !target.ticks.includes(t))];
  const tipPoint = data[shown];
  const tipFigure = tipPoint && tipExtra?.(tipPoint);

  return (
    <figure ref={root} className="lc" data-fill={fill ? '' : undefined} data-loading={loading ? '' : undefined} aria-label={label} aria-describedby={`${uid}-sum`} style={{ '--lc-h': `${height}px` } as CSSProperties}>
      <div
        ref={plot}
        className="lc-plot"
        data-phase={phase}
        data-active={activeIdx !== null ? '' : undefined}
        {...(hasData
          ? {
              role: 'slider',
              tabIndex: 0,
              'aria-orientation': 'horizontal' as const,
              'aria-label': `${label}. Use the arrow keys to move between points.`,
              'aria-valuemin': 0,
              'aria-valuemax': last,
              'aria-valuenow': at,
              'aria-valuetext': valueText,
              onKeyDown: onKey,
              onBlur: (e: FocusEvent<HTMLDivElement>) => !e.currentTarget.matches(':hover') && setActive(null),
              onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
                if (e.pointerType !== 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
                pick(e);
              },
              onPointerMove: (e: PointerEvent<HTMLDivElement>) => (e.pointerType === 'mouse' || e.currentTarget.hasPointerCapture(e.pointerId)) && pick(e),
              onPointerUp: (e: PointerEvent<HTMLDivElement>) => e.pointerType !== 'mouse' && setActive(null),
              onPointerCancel: () => setActive(null),
              onPointerLeave: (e: PointerEvent<HTMLDivElement>) => e.pointerType === 'mouse' && setActive(null),
            }
          : {})}
      >
        {w > 0 && (
          <svg className="lc-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            {hasData ? (
              <>
                <defs>
                  {series.map((s, i) => (
                    <linearGradient key={s.key} id={`${uid}-g${i}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" style={{ stopColor: colorOf(i), stopOpacity: 0.34 }} />
                      <stop offset="1" style={{ stopColor: colorOf(i), stopOpacity: 0 }} />
                    </linearGradient>
                  ))}
                </defs>
                {ticks.map((t) => (
                  <g key={t} ref={(el) => { if (el) els.current.ticks.set(t, el); else els.current.ticks.delete(t); }}>
                    <line className="lc-grid" x1={M.left} x2={w - M.right} y1="0" y2="0" />
                    <text className="lc-tick" x={M.left - 8} y="0" textAnchor="end" dominantBaseline="middle">{fmtTick(t)}</text>
                  </g>
                ))}
                {labelIdx.map((i) => {
                  const x = X(i, n);
                  return <text key={data[i].key} className="lc-tick" x={x} y={M.top + plotH + 18} textAnchor={x > w - 36 ? 'end' : 'middle'}>{data[i].axisLabel ?? data[i].label}</text>;
                })}
                <g className="lc-series">
                  {series.map((s, i) => (
                    <g key={s.key} ref={(el) => { els.current.groups[i] = el; }}>
                      {(s.area ?? i === 0) && <path className="lc-area" ref={(el) => { els.current.areas[i] = el; }} fill={`url(#${uid}-g${i})`} />}
                      <path className="lc-line" ref={(el) => { els.current.lines[i] = el; }} style={{ '--c': colorOf(i) } as CSSProperties} data-band={s.band ? '' : undefined} data-dashed={dashAttr(s.dashed)} pathLength={s.dashed ? undefined : 1} />
                    </g>
                  ))}
                </g>
                <line className="lc-cursor" ref={(el) => { els.current.cursor = el; }} y1={M.top} y2={M.top + plotH} />
                {series.map((s, i) => !s.band && <circle key={s.key} className="lc-dot" ref={(el) => { els.current.dots[i] = el; }} style={{ '--c': colorOf(i) } as CSSProperties} />)}
              </>
            ) : (
              <>
                {[0, 1, 2, 3].map((k) => <line key={k} className="lc-grid" x1={M.left} x2={w - M.right} y1={M.top + (plotH * k) / 3} y2={M.top + (plotH * k) / 3} />)}
                {loading && <path className="lc-skel" d={`M${M.left},${M.top + plotH * 0.7}C${M.left + plotW * 0.25},${M.top + plotH * 0.2} ${M.left + plotW * 0.45},${M.top + plotH * 0.9} ${M.left + plotW * 0.65},${M.top + plotH * 0.45}S${M.left + plotW * 0.9},${M.top + plotH * 0.3} ${M.left + plotW},${M.top + plotH * 0.25}`} />}
              </>
            )}
          </svg>
        )}
        {!hasData && !loading && <p className="lc-empty">{emptyLabel}</p>}
        {hasData && tipPoint && (
          <div className="lc-tip" ref={(el) => { els.current.tip = el; }} aria-hidden="true">
            <b className="lc-tip-h">{tipPoint.label}</b>
            {series.map((s, i) => !s.band && !hidden.includes(s.key) && tipPoint.values[s.key] !== undefined && (
              <div key={s.key} className="lc-tip-row">
                <i className="lc-sw" style={{ '--c': colorOf(i) } as CSSProperties} data-dashed={dashAttr(s.dashed)} />
                <span>{s.label}</span>
                <b>{fmt(tipPoint.values[s.key], s.key)}</b>
              </div>
            ))}
            {tipFigure && (
              <div className="lc-tip-row">
                <span>{tipFigure.label}</span>
                <b>{tipFigure.value}</b>
              </div>
            )}
          </div>
        )}
      </div>

      {legend && hasData && (
        <ul className="lc-legend">
          {series.map((s, i) => !s.band && (
            <li key={s.key}>
              <button type="button" className="lc-chip" aria-pressed={!hidden.includes(s.key)} onClick={() => toggle(s.key)}>
                <i className="lc-sw" style={{ '--c': colorOf(i) } as CSSProperties} data-dashed={dashAttr(s.dashed)} aria-hidden="true" />
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p id={`${uid}-sum`} className="sr">{summary}</p>
      {hasData && (
        <div className="sr">
          <table>
            <caption>{label}</caption>
            <thead>
              <tr><th scope="col">{categoryLabel}</th>{series.map((s) => <th key={s.key} scope="col">{s.label}</th>)}</tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key}><th scope="row">{d.label}</th>{series.map((s) => <td key={s.key}>{d.values[s.key] === undefined ? '' : fmt(d.values[s.key], s.key)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <span className="sr" role="status" aria-live="polite">{loading ? 'Loading' : ''}</span>
    </figure>
  );
};
