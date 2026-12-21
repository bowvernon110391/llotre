import { NextResponse, type NextRequest } from "next/server";
import { writeFile } from "node:fs/promises";
import { getProfile } from "@/lib/auth";
import { getSupabaseAdmin, getSupabaseServer } from "@/lib/supabase/server";
import { MAX_UPLOAD_BYTES, ensureDir, filePath, isAllowedMime, sweepDeletedFiles } from "@/lib/attachments";

/**
 * POST multipart/form-data { card_id, file } -> attachment row.
 * Membership is enforced by RLS on the card lookup (user client); the metadata row is
 * then inserted with the service role (clients have no INSERT on attachments).
 */
export async function POST(request: NextRequest) {
  const me = await getProfile();
  if (!me || me.status !== "approved") return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) {
    return NextResponse.json({ error: `File too large (max ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB)` }, { status: 413 });
  }

  const form = await request.formData().catch(() => null);
  const cardId = form?.get("card_id");
  const file = form?.get("file");
  if (typeof cardId !== "string" || !(file instanceof File)) {
    return NextResponse.json({ error: "card_id and file are required" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: `File too large (max ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB)` }, { status: 413 });
  }
  const mime = file.type || "application/octet-stream";
  if (!isAllowedMime(mime)) return NextResponse.json({ error: `File type not allowed: ${mime}` }, { status: 415 });

  const supabase = await getSupabaseServer();
  const { data: card } = await supabase.from("cards").select("id, board_id").eq("id", cardId).maybeSingle();
  if (!card) return NextResponse.json({ error: "card not found" }, { status: 404 });

  const id = crypto.randomUUID();
  const ext = (file.name.match(/\.([a-z0-9]{1,10})$/i)?.[1] ?? "").toLowerCase();
  const storedName = ext ? `${crypto.randomUUID()}.${ext}` : crypto.randomUUID();

  await ensureDir();
  await writeFile(filePath(storedName), Buffer.from(await file.arrayBuffer()), { flag: "wx" });

  const { data: row, error } = await getSupabaseAdmin()
    .from("attachments")
    .insert({
      id,
      card_id: card.id,
      board_id: card.board_id,
      uploader_id: me.id,
      filename: file.name.slice(0, 255) || "file",
      stored_name: storedName,
      mime,
      size_bytes: file.size,
    })
    .select()
    .single();

  if (error) {
    await import("node:fs/promises").then((fs) => fs.unlink(filePath(storedName)).catch(() => {}));
    console.error("attachment insert failed", error);
    return NextResponse.json({ error: "Could not save attachment" }, { status: 500 });
  }

  void sweepDeletedFiles().catch(() => {});
  return NextResponse.json(row);
}
