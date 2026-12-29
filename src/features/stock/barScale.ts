// Pure maths of the bars in the stock sheet: one shared scale per group, zero wherever the values put it. No DOM.

export type Bar = { width: number; negative: boolean } | null; // width: percent of the track, from the zero line; null: no figure, no fill
export type Scale = { zero: number; at: (value: number) => number; bars: Bar[] }; // zero, at(): percent from the left of the track

const SIDE = 0.04; // with both signs, the smaller side still gets this share of the track, so its bar is not cut to nothing
const known = (v: number | null): v is number => v !== null && Number.isFinite(v);

// full: what a full track is worth at least when nothing is negative (100 for percents). Larger values widen the scale, never saturate it.
export const barScale = (values: readonly (number | null)[], full = 0): Scale => {
  const all = values.filter(known);
  let low = Math.min(0, ...all);
  let high = Math.max(0, ...all);
  if (low === 0) high = Math.max(high, full);
  else if (high === 0) high = -low; // losses only: the zero line in the middle, so it is seen which side they are on
  else if (high > 0) {
    low = Math.min(low, (-high * SIDE) / (1 - SIDE));
    high = Math.max(high, (-low * SIDE) / (1 - SIDE));
  }
  const span = high - low || 1;
  const at = (v: number) => ((v - low) / span) * 100;
  return { zero: at(0), at, bars: values.map((v) => (known(v) ? { width: (Math.abs(v) / span) * 100, negative: v < 0 } : null)) };
};

// the change in percentage points from the first year with a figure to the last one; null with fewer than two
export const pointChange = (values: readonly (number | null)[]): { points: number; from: number } | null => {
  const at = values.flatMap((v, i) => (known(v) ? [i] : []));
  if (at.length < 2) return null;
  return { points: (values[at[at.length - 1]] as number) - (values[at[0]] as number), from: at[0] };
};
