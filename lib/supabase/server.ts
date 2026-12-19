import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "@/lib/supabase/config";

/**
 * Creates a Supabase client for use in Server Components or Route Handlers.
 * Reads and refreshes the auth session from cookies.
 *
 * Usage (Server Component):
 *   const supabase = await createServerClient();
 */
export async function createServerClient() {
  const cookieStore = await cookies();
  const { url, key } = getSupabaseConfig();

  return createSupabaseServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies; proxy.ts refreshes sessions.
        }
      },
    },
  });
}
