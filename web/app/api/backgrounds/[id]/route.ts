import { NextResponse, type NextRequest } from "next/server";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { getSupabaseServer } from "@/lib/supabase/server";
import { filePath, sweepDeletedFiles } from "@/lib/attachments";

/** GET: stream the background (?still=1 = static copy) if RLS lets the user see it. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/backgrounds/[id]">) {
  const { id } = await ctx.params;
  const supabase = await getSupabaseServer();
  const { data: row } = await supabase
    .from("board_backgrounds")
    .select("stored_name, still_name, mime")
    .eq("id", id)
    .maybeSingle();
  const still = request.nextUrl.searchParams.has("still");
  const name = still ? row?.still_name : row?.stored_name;
  if (!row || !name) return new NextResponse("Not found", { status: 404 });

  const p = filePath(name);
  const info = await stat(p).catch(() => null);
  if (!info) return new NextResponse("File missing", { status: 410 });

  return new NextResponse(Readable.toWeb(createReadStream(p)) as ReadableStream, {
    headers: {
      "Content-Type": still ? "image/webp" : row.mime,
      "Content-Length": String(info.size),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      // every upload gets a new id, so a given URL never changes
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}

/** DELETE: back to the plain colour (RLS: board members). */
export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/backgrounds/[id]">) {
  const { id } = await ctx.params;
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.from("board_backgrounds").delete().eq("id", id).select("id");
  if (error) {
    console.error("background delete failed", error);
    return NextResponse.json({ error: "Could not remove background" }, { status: 403 });
  }
  if (!data?.length) return NextResponse.json({ error: "not found" }, { status: 404 });
  await sweepDeletedFiles().catch(() => {});
  return NextResponse.json({ ok: true });
}
