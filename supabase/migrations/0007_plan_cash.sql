-- 0007_plan_cash: the personal savings plan (one row per user, including the cash / savings balance), and two new columns on positions:
-- the fees paid on a lot and the user's own ETF / Stock choice. Run it once in the Supabase SQL editor. Safe to run more than once.

create table if not exists public.user_plan (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  cash numeric not null default 0 check (cash >= 0),
  -- the currency of the four amounts; same list as user_settings (0002_currencies.sql)
  currency text not null default 'EUR' check (currency in ('EUR','USD','GBP','JPY','KRW','CHF','CAD','AUD','CNY','INR','SEK','NOK','DKK','SGD','HKD')),
  monthly_saving numeric not null default 0 check (monthly_saving >= 0),
  monthly_expenses numeric not null default 0 check (monthly_expenses >= 0),
  buffer_months int not null default 3 check (buffer_months between 1 and 12),
  goal text not null default 'wealth' check (goal in ('wealth','purchase','runway')),
  goal_amount numeric null check (goal_amount >= 0),
  goal_year int null,
  risk text not null default 'balanced' check (risk in ('cautious','balanced','growth')),
  updated_at timestamptz not null default now()
);

alter table public.user_plan enable row level security;

-- Each user can read and write only their own row.
drop policy if exists own_rows on public.user_plan;
create policy own_rows on public.user_plan for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Newer Supabase projects do not grant API access to new tables (see 0003_grants.sql).
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.user_plan to authenticated;
revoke all on table public.user_plan from anon;

alter table public.portfolio_positions add column if not exists fees numeric not null default 0 check (fees >= 0);
alter table public.portfolio_positions add column if not exists asset_type text null check (asset_type in ('ETF','Stock'));

-- let the API see the new table and columns at once
notify pgrst, 'reload schema';
