import { getSupabaseServer } from "@/lib/supabase/server";
import { relativeRedirect } from "@/lib/redirect";

export async function POST() {
  const supabase = await getSupabaseServer();
  await supabase.auth.signOut();
  return relativeRedirect("/login", 303);
}
