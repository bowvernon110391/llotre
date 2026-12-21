import { NextResponse, type NextRequest } from "next/server";
import { getProfile } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/server";

/** POST { action: "approve" | "reject" | "pending" } — admin only. */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/admin/users/[id]">) {
  const me = await getProfile();
  if (!me || me.status !== "approved" || me.role !== "admin") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await ctx.params;
  const body = (await request.json().catch(() => null)) as { action?: string } | null;
  const status =
    body?.action === "approve" ? "approved" : body?.action === "reject" ? "rejected" : body?.action === "pending" ? "pending" : null;
  if (!status) return NextResponse.json({ error: "bad action" }, { status: 400 });
  if (id === me.id) return NextResponse.json({ error: "cannot change your own status" }, { status: 400 });

  const { error } = await getSupabaseAdmin()
    .from("profiles")
    .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: me.id })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
