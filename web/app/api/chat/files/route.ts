import { NextResponse, type NextRequest } from "next/server";
import { unlink, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { getProfile } from "@/lib/auth";
import { getSupabaseAdmin, getSupabaseServer } from "@/lib/supabase/server";
import { MAX_UPLOAD_BYTES, ensureDir, filePath, isAllowedMime, isInlineImage } from "@/lib/attachments";

const MAX_UNSENT = 20;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST multipart/form-data { board_id, file } -> chat file, not yet attached to a message
 * (chat_send links it; a cron job removes files that are never sent).
 */
export async function POST(request: NextRequest) {
  const me = await getProfile();
  if (!me || me.status !== "approved") return fail("unauthorized", 401);

  const tooLarge = `File too large (max ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB)`;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 64 * 1024) return fail(tooLarge, 413);

  const form = await request.formData().catch(() => null);
  const boardId = form?.get("board_id");
  const file = form?.get("file");
  if (typeof boardId !== "string" || !(file instanceof File)) return fail("board_id and file are required", 400);
  if (file.size > MAX_UPLOAD_BYTES) return fail(tooLarge, 413);
  const mime = file.type || "application/octet-stream";
  if (!isAllowedMime(mime)) return fail(`File type not allowed: ${mime}`, 415);

  const supabase = await getSupabaseServer();
  const { data: room } = await supabase.rpc("chat_room", { p_board: boardId });
  if (!(room as { can_write?: boolean } | null)?.can_write) return fail("Chat not found", 404);

  const admin = getSupabaseAdmin();
  const { count } = await admin
    .from("chat_attachments")
    .select("id", { count: "exact", head: true })
    .eq("uploader_id", me.id)
    .is("message_id", null);
  if ((count ?? 0) >= MAX_UNSENT) return fail("Too many files waiting to be sent. Send or remove some first.", 429);

  const bytes = Buffer.from(await file.arrayBuffer());
  let size: { width: number | null; height: number | null } = { width: null, height: null };
  if (isInlineImage(mime)) {
    // displayed size (EXIF rotation applied), so the chat doesn't jump while images load
    const meta = await sharp(bytes).metadata().catch(() => null);
    if (meta?.width && meta.height) {
      const h = meta.pageHeight ?? meta.height;
      size = (meta.orientation ?? 1) >= 5 ? { width: h, height: meta.width } : { width: meta.width, height: h };
    }
  }

  const ext = (file.name.match(/\.([a-z0-9]{1,10})$/i)?.[1] ?? "").toLowerCase();
  const storedName = ext ? `${crypto.randomUUID()}.${ext}` : crypto.randomUUID();
  await ensureDir();
  await writeFile(filePath(storedName), bytes, { flag: "wx" });

  const { data: row, error } = await admin
    .from("chat_attachments")
    .insert({
      board_id: boardId,
      uploader_id: me.id,
      filename: file.name.slice(0, 255) || "file",
      stored_name: storedName,
      mime,
      size_bytes: file.size,
      ...size,
    })
    .select("id, filename, mime, size_bytes, width, height")
    .single();
  if (error) {
    await unlink(filePath(storedName)).catch(() => {});
    console.error("chat file insert failed", error);
    return fail("Could not save file", 500);
  }
  return NextResponse.json(row);
}
