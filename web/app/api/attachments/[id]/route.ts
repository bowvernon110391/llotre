import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";
import { sweepDeletedFiles } from "@/lib/attachments";
import { fileResponse } from "@/lib/file-response";

/** GET: stream the file if the user can see the attachment row (RLS = board membership). */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/attachments/[id]">) {
  const { id } = await ctx.params;
  const supabase = await getSupabaseServer();
  const { data: row } = await supabase
    .from("attachments")
    .select("filename, stored_name, mime")
    .eq("id", id)
    .maybeSingle();
  if (!row) return new NextResponse("Not found", { status: 404 });
  return fileResponse(row);
}

/** DELETE: remove the row (RLS) and its file. */
export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/attachments/[id]">) {
  const { id } = await ctx.params;
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.from("attachments").delete().eq("id", id).select("id");
  if (error) {
    console.error("attachment delete failed", error);
    return NextResponse.json({ error: "Could not delete attachment" }, { status: 403 });
  }
  if (!data?.length) return NextResponse.json({ error: "not found" }, { status: 404 });
  await sweepDeletedFiles().catch(() => {});
  return NextResponse.json({ ok: true });
}
