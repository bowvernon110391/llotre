import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { io } from "next/cache";

/** Server Supabase client bound to the request's session cookies (RLS applies). */
export async function getSupabaseServer() {
  const cookieStore = await cookies();
  // supabase-js reads Date.now() (token expiry); mark everything after this as request-time IO.
  await io();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          try {
            toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component: cookies are read-only there; proxy refreshes them.
          }
        },
      },
    },
  );
}

/** Service-role client. Bypasses RLS — only for admin paths, never in client code. */
export function getSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
