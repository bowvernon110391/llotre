import { NextResponse, type NextRequest } from "next/server";
import { unlink, writeFile } from "node:fs/promises";
import { getProfile } from "@/lib/auth";
import { getSupabaseAdmin, getSupabaseServer } from "@/lib/supabase/server";
import { ensureDir, filePath, sweepDeletedFiles } from "@/lib/attachments";
import { BadBackground, prepareBackground, type PreparedBackground } from "@/lib/background-files";
import { MAX_BACKGROUND_BYTES } from "@/lib/backgrounds";

const TOO_LARGE = `File too large (max ${MAX_BACKGROUND_BYTES / 1048576} MB)`;

/**
 * POST multipart/form-data { board_id, file } -> { id, kind, animated }.
 * Any board member may upload (same rule as changing the colour). DB triggers point the
 * board at the new file and drop the previous one.
 */
export async function POST(request: NextRequest) {
  const me = await getProfile();
  if (!me || me.status !== "approved") return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BACKGROUND_BYTES + 64 * 1024) {
    return NextResponse.json({ error: TOO_LARGE }, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const boardId = form?.get("board_id");
  const file = form?.get("file");
  if (typeof boardId !== "string" || !(file instanceof File)) {
    return NextResponse.json({ error: "board_id and file are required" }, { status: 400 });
  }
  if (file.size > MAX_BACKGROUND_BYTES) return NextResponse.json({ error: TOO_LARGE }, { status: 413 });

  // Explicit membership check: admins can *read* any board but must not change it.
  const supabase = await getSupabaseServer();
  const { data: member } = await supabase
    .from("board_members")
    .select("board_id")
    .eq("board_id", boardId)
    .eq("user_id", me.id)
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "board not found" }, { status: 404 });

  let bg: PreparedBackground;
  try {
    bg = await prepareBackground(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof BadBackground) return NextResponse.json({ error: e.message }, { status: 415 });
    throw e;
  }

  const storedName = `${crypto.randomUUID()}.${bg.ext}`;
  const stillName = bg.still ? `${crypto.randomUUID()}.webp` : null;
  const cleanup = () =>
    Promise.all([storedName, stillName].map((n) => (n ? unlink(filePath(n)).catch(() => {}) : null)));

  try {
    await ensureDir();
    await writeFile(filePath(storedName), bg.data, { flag: "wx" });
    if (bg.still && stillName) await writeFile(filePath(stillName), bg.still, { flag: "wx" });
  } catch (e) {
    await cleanup();
    throw e;
  }

  const { data: row, error } = await getSupabaseAdmin()
    .from("board_backgrounds")
    .insert({
      board_id: boardId,
      uploader_id: me.id,
      kind: bg.kind,
      animated: bg.animated,
      stored_name: storedName,
      still_name: stillName,
      mime: bg.mime,
      size_bytes: bg.data.length,
    })
    .select("id, kind, animated")
    .single();
  if (error) {
    await cleanup();
    console.error("background insert failed", error);
    return NextResponse.json({ error: "Could not save background" }, { status: 500 });
  }

  void sweepDeletedFiles().catch(() => {});
  return NextResponse.json(row);
}
