// Supported display currencies, conversion with any-base rates, and money / percent formatting. Pure.
// To add a currency: add one entry here and allow it in the user_settings check constraint and the /api/fx server.
// Every code here converts and displays (saved amounts may be in any of them); only DISPLAY_CURRENCIES can be picked as the display currency.
export const CURRENCIES = [
  { code: 'EUR', symbol: '€', fractionDigits: 2 },
  { code: 'USD', symbol: '$', fractionDigits: 2 },
  { code: 'GBP', symbol: '£', fractionDigits: 2 },
  { code: 'JPY', symbol: '¥', fractionDigits: 0 },
  { code: 'KRW', symbol: '₩', fractionDigits: 0 },
  { code: 'CHF', symbol: 'Fr.', fractionDigits: 2 },
  { code: 'CAD', symbol: 'C$', fractionDigits: 2 },
  { code: 'AUD', symbol: 'A$', fractionDigits: 2 },
  { code: 'CNY', symbol: 'CN¥', fractionDigits: 2 },
  { code: 'INR', symbol: '₹', fractionDigits: 2 },
  { code: 'SEK', symbol: 'kr', fractionDigits: 2 },
  { code: 'NOK', symbol: 'kr', fractionDigits: 2 },
  { code: 'DKK', symbol: 'kr', fractionDigits: 2 },
  { code: 'SGD', symbol: 'S$', fractionDigits: 2 },
  { code: 'HKD', symbol: 'HK$', fractionDigits: 2 },
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number]['code'];

// units of each currency per 1 of any common base
export type Rates = Partial<Record<string, number>>;

export const DEFAULT_CURRENCY: CurrencyCode = 'EUR';

export const isCurrencyCode = (value: unknown): value is CurrencyCode => CURRENCIES.some((c) => c.code === value);

// the choices of the two display-currency pickers (the tools dock and the account preferences), in this order
export const DISPLAY_CURRENCIES: readonly CurrencyCode[] = ['EUR', 'USD', 'GBP', 'CHF', 'JPY'];
export const DISPLAY_OPTIONS = DISPLAY_CURRENCIES.map((code) => ({ value: code, label: `${CURRENCIES.find((c) => c.code === code)!.symbol} ${code}` }));

export const isDisplayCurrency = (value: unknown): value is CurrencyCode => DISPLAY_CURRENCIES.some((c) => c === value);

// amount * rates[to] / rates[from]; null when a needed rate is missing or unusable (never guesses)
export const convert = (amount: number, from: string, to: string, rates: Rates): number | null => {
  if (from === to) return amount;
  const rateFrom = rates[from];
  const rateTo = rates[to];
  if (!rateFrom || !rateTo || !Number.isFinite(rateFrom) || !Number.isFinite(rateTo)) return null;
  return (amount * rateTo) / rateFrom;
};

export const formatMoney = (amount: number, currency: string, locale?: string): string => {
  const digits = CURRENCIES.find((c) => c.code === currency)?.fractionDigits ?? 2;
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
};

export const MASKED = '•••'; // stands for a hidden number

// an amount while amounts are hidden: the sign and the currency only. short: for a narrow chart axis. Never throws, whatever the code.
export const maskMoney = (amount: number, currency: string, short = false): string =>
  `${amount < 0 ? '-' : ''}${CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency}${MASKED}${short ? '' : '.••'}`;

// n is already a percent (1.5 means 1.5%); explicit + for gains, no sign for zero
export const formatPct = (n: number, locale?: string): string =>
  `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(n)}%`;
