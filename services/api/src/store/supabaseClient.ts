import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config/env';

let cachedClient: SupabaseClient | null | undefined;

function isValidSupabaseConfig(url: string, key: string): boolean {
  const cleanUrl = url.trim();
  const cleanKey = key.trim();
  if (!cleanUrl || !cleanKey) return false;
  if (cleanUrl.startsWith('your_') || cleanKey.startsWith('your_')) return false;
  return cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://');
}

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;

  if (!isValidSupabaseConfig(env.supabaseUrl, env.supabaseServiceKey)) {
    cachedClient = null;
    return null;
  }

  cachedClient = createClient(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

/**
 * Best-effort non-blocking mirror to Supabase when SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SERVICE_KEY are configured.
 */
export function mirrorToSupabase(table: string, row: Record<string, unknown>): void {
  const client = getSupabaseClient();
  if (!client) return;

  void Promise.resolve(client.from(table).upsert(row))
    .then(({ error }) => {
      if (error) {
        console.warn(`[Supabase Mirror] Failed upserting into ${table}: ${error.message}`);
      }
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Supabase Mirror] Unexpected error on ${table}: ${msg}`);
    });
}
