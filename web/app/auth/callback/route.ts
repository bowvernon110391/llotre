import type { NextRequest } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { relativeRedirect } from "@/lib/redirect";

/** OAuth PKCE callback: exchange ?code for a session cookie. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await getSupabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return relativeRedirect(safeNext(searchParams.get("next")));
  }
  return relativeRedirect("/login?error=auth");
}
