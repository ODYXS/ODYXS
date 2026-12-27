-- 0009_buy_next_position: the order of the Buy Next queue. null = not placed by the user yet: listed after the placed ones, oldest first.
-- Run it once in the Supabase SQL editor, after 0008. Safe to run more than once. Policies and grants of buy_next (0008) already cover the column.

alter table public.buy_next add column if not exists position integer null;

-- let the API see the new column at once
notify pgrst, 'reload schema';
