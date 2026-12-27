// The plan row after money is added to, taken from, or set as the cash balance. No React.
import { parseNumber } from '../../lib/compound';
import type { CurrencyCode } from '../../lib/currency';
import type { Plan } from './planData';
import { planInCurrency } from './planForm';
import type { Convert } from './planForm';

export type CashWay = 'add' | 'withdraw' | 'set';
export type CashResult = { ok: true; plan: Plan } | { ok: false; message: string };

const refused = (message: string): CashResult => ({ ok: false, message });

export const cashAfter = (plan: Plan, way: CashWay, raw: string, currency: CurrencyCode, convert: Convert): CashResult => {
  const typed = parseNumber(raw);
  if (!(typed >= 0 && typed <= 1e9)) return refused(raw.trim() === '' ? 'Enter an amount.' : 'Enter an amount from 0 to 1,000,000,000.');
  // money going in or out leaves a balance in its own currency; a first balance, or a new total, takes the chosen one
  const to = way !== 'set' && plan.cash > 0 ? plan.currency : currency;
  const moved = planInCurrency(way === 'set' ? { ...plan, cash: 0 } : plan, to, convert);
  const amount = convert(typed, currency, to);
  if (!moved || amount === null) return refused('Exchange rates are unavailable, so this cannot be converted right now.');
  const cash = Math.round((way === 'set' ? amount : moved.cash + (way === 'add' ? amount : -amount)) * 100) / 100;
  if (cash < 0) return refused('That is more than your cash. The balance cannot go below zero.');
  return { ok: true, plan: { ...moved, cash } };
};
