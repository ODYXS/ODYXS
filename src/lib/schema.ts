// The site is deployed before the owner runs a new migration by hand: these tell a missing table or column apart from a real failure.
import type { SupabaseClient } from '@supabase/supabase-js';

// Postgres: undefined column / table. PostgREST: column / table not in its schema cache.
const MISSING = ['42703', '42P01', 'PGRST204', 'PGRST205'];

export const isMissingSchema = (error: { code?: string } | null | undefined): boolean => MISSING.includes(error?.code ?? '');

// true only when the columns can be read. Asks for no rows, so it costs nothing and works on an empty table.
export const columnsReady = async (client: Pick<SupabaseClient, 'from'>, table: string, columns: string): Promise<boolean> => {
  try {
    const { error } = await client.from(table).select(columns).limit(0);
    return !error;
  } catch {
    return false;
  }
};
