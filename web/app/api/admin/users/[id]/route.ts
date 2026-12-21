import { NextResponse, type NextRequest } from "next/server";
import { getProfile } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { sweepDeletedFiles } from "@/lib/attachments";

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

/**
 * DELETE — admin only, rejected users only. Removes the auth user; the profile and its
 * memberships/comments/attachments cascade. Refused while the user still owns boards.
 * Not a ban: signing in again creates a fresh pending account.
 */
export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/admin/users/[id]">) {
  const me = await getProfile();
  if (!me || me.status !== "approved" || me.role !== "admin") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  if (id === me.id) return NextResponse.json({ error: "cannot delete yourself" }, { status: 400 });

  const admin = getSupabaseAdmin();
  const { data: target } = await admin.from("profiles").select("status, role").eq("id", id).maybeSingle();
  if (!target) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (target.role === "admin") return NextResponse.json({ error: "cannot delete an admin" }, { status: 400 });
  if (target.status !== "rejected") return NextResponse.json({ error: "reject the user first" }, { status: 400 });

  const { data: owned } = await admin.from("boards").select("title").eq("owner_id", id);
  if (owned?.length) {
    const names = owned.map((b) => `"${b.title}"`).join(", ");
    return NextResponse.json({ error: `owns ${owned.length} board(s): ${names}. Delete those first.` }, { status: 409 });
  }

  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) {
    console.error("delete user failed", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await sweepDeletedFiles().catch(() => {});
  return NextResponse.json({ ok: true });
}
