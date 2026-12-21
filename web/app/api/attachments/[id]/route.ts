import { NextResponse, type NextRequest } from "next/server";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { getSupabaseServer } from "@/lib/supabase/server";
import { filePath, isInlineImage, sweepDeletedFiles } from "@/lib/attachments";

/** GET: stream the file if the user can see the attachment row (RLS = board membership). */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/attachments/[id]">) {
  const { id } = await ctx.params;
  const supabase = await getSupabaseServer();
  const { data: row } = await supabase
    .from("attachments")
    .select("filename, stored_name, mime, size_bytes")
    .eq("id", id)
    .maybeSingle();
  if (!row) return new NextResponse("Not found", { status: 404 });

  const p = filePath(row.stored_name);
  const info = await stat(p).catch(() => null);
  if (!info) return new NextResponse("File missing", { status: 410 });

  const inline = isInlineImage(row.mime);
  const encoded = encodeURIComponent(row.filename);
  const ascii = row.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const stream = Readable.toWeb(createReadStream(p)) as ReadableStream;

  return new NextResponse(stream, {
    headers: {
      "Content-Type": inline ? row.mime : "application/octet-stream",
      "Content-Length": String(info.size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encoded}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "private, max-age=3600",
    },
  });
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
