import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";

let _client: SupabaseClient | null = null;

/**
 * Returns the Supabase browser client (lazy singleton).
 * Only call this from Client Components or browser-side code.
 */
export function getSupabaseClient(): SupabaseClient {
  if (_client) return _client;

  const { url, key } = getSupabaseConfig();
  _client = createBrowserClient(url, key);
  return _client;
}
