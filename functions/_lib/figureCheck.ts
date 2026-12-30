// Which numbers and dates of an Ask AI answer are not in the text the model was given. Only for the log (api/ask.ts): answers are never changed.
// Rounding, thousands separators, French decimal commas and written dates (English or French) against ISO dates all count as found.
type DateFound = { token: string; y?: number; m: number; d?: number };

const MONTH = '(january|february|march|april|may|june|july|august|september|october|november|december|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|janv|jan|fevr|feb|mar|apr|avr|juil|jun|jul|aug|sept|sep|oct|nov|dec)(?![a-z])';
const MONTH_STARTS = [/^ja/, /^f/, /^mar/, /^a[pv]r/, /^ma[yi]/, /^ju(?:n|in)/, /^ju(?:l|il)/, /^a[uo]/, /^s/, /^o/, /^n/, /^d/];
const monthOf = (name: string) => MONTH_STARTS.findIndex((start) => start.test(name)) + 1;
const DAY = '(3[01]|[12]\\d|0?[1-9])';
const YEAR = '((?:19|20)\\d{2})(?!\\d)';
const year = (s?: string) => (s ? Number(s) : undefined);

// Tried in this order; what one form takes is no longer there for the next.
const DATE_FORMS: [RegExp, (groups: string[]) => Omit<DateFound, 'token'>][] = [
  [/(?<!\d)((?:19|20)\d{2})-(\d{2})-(\d{2})(?!\d)/g, ([y, m, d]) => ({ y: Number(y), m: Number(m), d: Number(d) })],
  [new RegExp(`(?<![\\d.,])${DAY}(?:er|st|nd|rd|th)? +${MONTH}(?:\\.?,? +${YEAR})?`, 'g'), ([d, m, y]) => ({ y: year(y), m: monthOf(m), d: Number(d) })],
  [new RegExp(`(?<![a-z])${MONTH}\\.? +${DAY}(?:st|nd|rd|th)?(?![a-z\\d]|[.,]\\d)(?:,? +${YEAR})?`, 'g'), ([m, d, y]) => ({ y: year(y), m: monthOf(m), d: Number(d) })],
  [new RegExp(`(?<![a-z])${MONTH}\\.? +${YEAR}`, 'g'), ([m, y]) => ({ y: Number(y), m: monthOf(m) })],
];

// Digits stuck to a letter (CW8, Q4) are names, not figures. The first form is "8 402,35".
const NUMBER = /(?<![\p{L}\d_])(?:\d{1,3}(?:[ \u00a0\u202f]\d{3}(?!\d))+(?:[.,]\d+)?|\d+(?:[.,]\d+)*)/gu;

const read = (text: string): { dates: DateFound[]; numbers: string[] } => {
  let rest = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const dates: DateFound[] = [];
  for (const [form, parts] of DATE_FORMS) {
    rest = rest.replace(form, (token: string, ...groups: string[]) => {
      dates.push({ token, ...parts(groups) });
      return ' ';
    });
  }
  return { dates, numbers: rest.match(NUMBER) ?? [] };
};

// "8,402" is eight thousand in English and 8.402 in French, so both readings count.
const readings = (token: string): { value: number; places: number }[] => {
  const s = token.replace(/\s/g, '');
  const separators = s.match(/[.,]/g) ?? [];
  if (separators.length === 0) return [{ value: Number(s), places: 0 }];
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const decimal = { value: Number(`${s.slice(0, last).replace(/[.,]/g, '')}.${s.slice(last + 1)}`), places: s.length - last - 1 };
  const thousands = { value: Number(s.replace(/[.,]/g, '')), places: 0 };
  if (new Set(separators).size > 1) return [decimal];
  if (separators.length > 1) return [thousands];
  return /^[1-9]\d{0,2}[.,]\d{3}$/.test(s) ? [decimal, thousands] : [decimal];
};

export const unsupportedFigures = (answer: string, given: string): string[] => {
  const said = read(answer);
  const data = read(given);
  const values = data.numbers.flatMap((t) => [t, ...t.split(/\s+/)]).flatMap(readings).map((r) => r.value);
  const years = new Set([...data.dates.map((d) => d.y), ...values]);

  const found = (token: string): boolean => {
    if (/^(?:19|20)\d{2}$/.test(token)) return years.has(Number(token)); // a year is never a rounded figure
    return readings(token).some(({ value, places }) => {
      // "about 8,400" for 8402.35: the closing zeros of a round figure are rounding too, within 1%
      const zeros = places === 0 ? /0*$/.exec(String(value))![0].length : 0;
      const slack = Math.max(0.5 * 10 ** -places, zeros ? Math.min(0.5 * 10 ** zeros, value / 100) : 0) + 1e-9;
      return values.some((v) => Math.abs(v - value) <= slack);
    });
  };
  const dated = said.dates.filter((a) => !data.dates.some((k) => (a.y === undefined || a.y === k.y) && a.m === k.m && (a.d === undefined || a.d === k.d)));
  // a spaced group may also be two figures side by side ("CAC 40 500 points")
  const numbered = said.numbers.filter((t) => !found(t) && !(/\s/.test(t) && t.split(/\s+/).every(found)));
  return [...new Set([...dated.map((d) => d.token), ...numbered])];
};
