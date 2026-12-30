// The price chart of the Stock Deep-Dive: one line drawn in real pixels, a dashed line at the target price, a dotted one at the previous close (1D).
// Scrub with the mouse, a finger (vertical moves still scroll) or the arrow keys: a crosshair with a small tooltip marks the point, and the parent
// shows its figures above the chart.
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { curvePath, nearestIndex, niceTicks, stepIndex } from '../../components/charts/chartMath';
import type { Pt } from '../../components/charts/chartMath';
import type { StockRange } from '../../lib/prefs';
import type { Tone } from '../dashboard/dashboardMath';
import { axisLabels, chartSpan, labelAtEnd, tickText } from './stockMath';
import type { ChartPoint } from './stockMath';

type StockChartProps = {
  points: ChartPoint[]; // already in the currency shown
  range: StockRange;
  timeZone: string;
  previousClose: number | null;
  target: number | null;
  tone: Tone; // the direction over the range
  label: string; // names the slider
  valueText: string; // the active point in words
  tip: { price: string; when: string }; // the active point, for the tooltip
  active: number | null;
  onActive: (index: number | null) => void;
  dim: boolean; // another range is loading
};

const TOP = 14;
const BOTTOM = 26;
const LEFT = 2;

export const StockChart = ({ points, range, timeZone, previousClose, target, tone, label, valueText, tip, active, onActive, dim }: StockChartProps) => {
  const uid = useId().replace(/:/g, '');
  const plot = useRef<HTMLDivElement>(null);
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = plot.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const n = points.length;
  const last = n - 1;
  const view = useMemo(() => {
    const { lo, hi, targetFits } = chartSpan(points, previousClose, target);
    const ticks = niceTicks(lo, hi);
    const [bottom, top] = [ticks[0], ticks[ticks.length - 1]];
    const texts = ticks.map((t) => tickText(t, ticks[1] - ticks[0]));
    const gutter = Math.max(...texts.map((t) => t.length)) * 7 + 12; // digits of the axis font
    const plotW = Math.max(w - LEFT - gutter, 1);
    const plotH = Math.max(h - TOP - BOTTOM, 1);
    const x = (i: number) => (n > 1 ? LEFT + (i / (n - 1)) * plotW : LEFT + plotW / 2);
    const y = (v: number) => TOP + plotH - ((v - bottom) / (top - bottom || 1)) * plotH;
    const pts = points.map((p, i): Pt => [x(i), y(p.c)]);
    const line = curvePath(pts, 'linear');
    return { ticks, texts, plotW, plotH, x, y, pts, line, area: `${line}L${x(n - 1)},${TOP + plotH}L${x(0)},${TOP + plotH}Z`, labels: axisLabels(points, range, plotW, timeZone), targetFits };
  }, [points, previousClose, target, w, h, n, range, timeZone]);
  const { ticks, texts, plotW, plotH, x, y, pts, line, area, labels, targetFits } = view;

  const at = active === null ? last : Math.min(active, last);
  const pick = (e: PointerEvent<HTMLDivElement>) => onActive(nearestIndex(e.clientX - e.currentTarget.getBoundingClientRect().left, LEFT, plotW, n));
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      if (active !== null) e.preventDefault(); // the first Escape leaves the scrub, the next one closes the sheet
      return onActive(null);
    }
    const next = stepIndex(e.key, at, last);
    if (next === null) return;
    e.preventDefault();
    onActive(next);
  };

  const refs = [
    ...(previousClose === null ? [] : [{ key: 'prev', at: previousClose, text: 'Previous close' }]),
    ...(target !== null && targetFits ? [{ key: 'target', at: target, text: 'Your target' }] : []),
  ];

  return (
    <div
      ref={plot}
      className="st-plot"
      data-tone={tone}
      data-dim={dim || undefined}
      data-active={active !== null || undefined}
      role="slider"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={at}
      aria-valuetext={valueText}
      onKeyDown={keys}
      onBlur={() => onActive(null)}
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
        pick(e);
      }}
      onPointerMove={(e) => (e.pointerType === 'mouse' || e.currentTarget.hasPointerCapture(e.pointerId)) && pick(e)}
      onPointerUp={(e) => e.pointerType !== 'mouse' && onActive(null)}
      onPointerCancel={() => onActive(null)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onActive(null)}
    >
      {w > 0 && (
        <svg key={range} className="st-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-g`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="st-stop" stopOpacity="0.22" />
              <stop offset="1" className="st-stop" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t, i) => (
            <g key={t}>
              <line className="st-grid" x1={LEFT} x2={LEFT + plotW} y1={y(t)} y2={y(t)} />
              <text className="st-tick" x={w} y={y(t)} textAnchor="end" dominantBaseline="middle">{texts[i]}</text>
            </g>
          ))}
          {labels.map(({ i, text }) => {
            const half = text.length * 3.5;
            const cx = x(i);
            return <text key={i} className="st-tick" x={cx - half < 0 ? 0 : cx} y={TOP + plotH + 18} textAnchor={cx - half < 0 ? 'start' : cx + half > w ? 'end' : 'middle'}>{text}</text>;
          })}
          <path d={area} fill={`url(#${uid}-g)`} />
          <path className="st-line" d={line} />
          {refs.map((r) => {
            const base = y(r.at) - 5 < TOP ? y(r.at) + 13 : y(r.at) - 5;
            const end = labelAtEnd(pts, base, r.text.length * 7, LEFT + 4, LEFT + plotW - 4);
            return (
              <g key={r.key} className={`st-ref st-ref-${r.key}`}>
                <line x1={LEFT} x2={LEFT + plotW} y1={y(r.at)} y2={y(r.at)} />
                <text x={end ? LEFT + plotW - 4 : LEFT + 4} y={base} textAnchor={end ? 'end' : 'start'}>{r.text}</text>
              </g>
            );
          })}
          {active !== null && (
            <>
              <line className="st-cursor" x1={x(at)} x2={x(at)} y1={TOP} y2={TOP + plotH} />
              <line className="st-cursor" x1={LEFT} x2={LEFT + plotW} y1={y(points[at].c)} y2={y(points[at].c)} />
            </>
          )}
          <circle className="st-dot" cx={x(at)} cy={y(points[at].c)} r={active === null ? 3.5 : 5} />
        </svg>
      )}
      {/* shifted left by its own share of the width, so it never leaves the chart; in the half away from the point */}
      {w > 0 && active !== null && (
        <div className="st-tip" aria-hidden="true" data-low={y(points[at].c) < h / 2 || undefined} style={{ left: x(at), transform: `translateX(${(-x(at) / w) * 100}%)` }}>
          <b>{tip.price}</b>
          <span>{tip.when}</span>
        </div>
      )}
    </div>
  );
};
