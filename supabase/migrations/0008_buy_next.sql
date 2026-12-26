-- 0008_buy_next: the "Buy next" queue (one row per ticker a user plans to buy), the month log (what was put in each month and the risk score of
-- that month), a target price on watchlist items, a one-line note on positions, and the formatted version of a Grok brief.
-- Run it once in the Supabase SQL editor, after 0007. Safe to run more than once.

-- What the user plans to buy, with an optional planned amount; one entry per ticker per user.
create table if not exists public.buy_next (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ticker text not null check (char_length(ticker) between 1 and 12),
  region text not null check (region in ('US','EU')),
  amount numeric null check (amount >= 0),
  -- the currency of the amount; same list as user_settings (0002_currencies.sql)
  currency text null check (currency in ('EUR','USD','GBP','JPY','KRW','CHF','CAD','AUD','CNY','INR','SEK','NOK','DKK','SGD','HKD')),
  created_at timestamptz not null default now(),
  unique (user_id, ticker)
);

-- One row per user and month: the money put in (in one currency) and the risk score noted that month.
create table if not exists public.month_log (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month date not null check (extract(day from month) = 1),
  contributed numeric not null default 0 check (contributed >= 0),
  currency text not null default 'EUR' check (currency in ('EUR','USD','GBP','JPY','KRW','CHF','CAD','AUD','CNY','INR','SEK','NOK','DKK','SGD','HKD')),
  risk_score int null check (risk_score between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

alter table public.buy_next enable row level security;
alter table public.month_log enable row level security;

-- Each user can read and write only their own rows.
drop policy if exists own_rows on public.buy_next;
create policy own_rows on public.buy_next for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists own_rows on public.month_log;
create policy own_rows on public.month_log for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Newer Supabase projects do not grant API access to new tables (see 0003_grants.sql).
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.buy_next, public.month_log to authenticated;
revoke all on table public.buy_next, public.month_log from anon;

-- in the ticker's own currency
alter table public.watchlist_items add column if not exists target_price numeric null check (target_price > 0);
-- the one-line "why I bought this"
alter table public.portfolio_positions add column if not exists note text null check (char_length(note) <= 280);

-- the brief as the AI formatted it (without the raw items); null = never formatted. Readable by everyone and written by the owner only, like the
-- rest of the row (policies in 0004_grok_briefs.sql).
alter table public.grok_briefs add column if not exists formatted jsonb null check (jsonb_typeof(formatted) = 'object' and char_length(formatted::text) <= 60000);

-- let the API see the new tables and columns at once
notify pgrst, 'reload schema';
