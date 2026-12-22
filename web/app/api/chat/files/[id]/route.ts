import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";
import { sweepDeletedFiles } from "@/lib/attachments";
import { fileResponse } from "@/lib/file-response";

/** GET: stream the file if RLS lets the user see its row (room readers; unsent = uploader only). */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/chat/files/[id]">) {
  const { id } = await ctx.params;
  const supabase = await getSupabaseServer();
  const { data: row } = await supabase
    .from("chat_attachments")
    .select("filename, stored_name, mime")
    .eq("id", id)
    .maybeSingle();
  if (!row) return new NextResponse("Not found", { status: 404 });
  return fileResponse(row);
}

/** DELETE: drop an upload that was not sent yet (RLS). Sent files go with their message. */
export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/chat/files/[id]">) {
  const { id } = await ctx.params;
  const supabase = await getSupabaseServer();
  const { data } = await supabase.from("chat_attachments").delete().eq("id", id).select("id");
  if (!data?.length) return NextResponse.json({ error: "not found" }, { status: 404 });
  await sweepDeletedFiles().catch(() => {});
  return NextResponse.json({ ok: true });
}
