// Whether columns added by a later migration are there: null = not asked or still asking (signed out: never asked), false = missing.
import { useEffect, useState } from 'react';
import { columnsReady } from '../../../lib/schema';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/useAuth';

// needs: { table: 'column,column' }; a module-level constant, so the check runs once per sign-in
export const useColumns = (needs: Record<string, string>): boolean | null => {
  const signedIn = useAuth().status === 'signed-in';
  const [ready, setReady] = useState<boolean | null>(null);

  useEffect(() => {
    setReady(null);
    const client = supabase;
    if (!client || !signedIn) return;
    let cancelled = false;
    void Promise.all(Object.entries(needs).map(([table, columns]) => columnsReady(client, table, columns))).then((all) => !cancelled && setReady(all.every(Boolean)));
    return () => {
      cancelled = true;
    };
  }, [signedIn, needs]);

  return ready;
};
