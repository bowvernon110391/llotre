import "server-only";
import path from "node:path";
import { mkdir, unlink } from "node:fs/promises";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024);

export function attachmentsDir() {
  return path.resolve(process.env.ATTACHMENTS_DIR ?? "./data/attachments");
}

export async function ensureDir() {
  await mkdir(attachmentsDir(), { recursive: true });
}

/** stored_name is always a server-generated uuid (+ext); reject anything else. */
export function filePath(storedName: string) {
  if (!/^[0-9a-f-]{36}(\.[a-z0-9]{1,10})?$/.test(storedName)) throw new Error("bad stored name");
  return path.join(attachmentsDir(), storedName);
}

const ALLOWED = [
  /^image\/(png|jpeg|gif|webp|avif|bmp)$/,
  /^application\/pdf$/,
  /^text\/(plain|csv|markdown)$/,
  /^application\/(zip|x-zip-compressed|x-7z-compressed|x-rar-compressed|gzip|x-tar)$/,
  /^application\/(msword|vnd\.openxmlformats-officedocument\..+|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.oasis\.opendocument\..+|rtf|json)$/,
  /^audio\/(mpeg|ogg|wav|mp4)$/,
  /^video\/(mp4|webm|quicktime)$/,
];
export const isAllowedMime = (mime: string) => ALLOWED.some((r) => r.test(mime));

/** Images safe to render inline (no SVG: it can carry script). */
export const isInlineImage = (mime: string) => /^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(mime);

/** Remove files whose rows were deleted (queue filled by a DB trigger, incl. cascades). */
export async function sweepDeletedFiles() {
  const admin = getSupabaseAdmin();
  const { data } = await admin.rpc("deleted_files_list", { max_rows: 200 });
  const done: string[] = [];
  for (const name of (data ?? []) as string[]) {
    try {
      await unlink(filePath(name));
      done.push(name);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") done.push(name);
    }
  }
  if (done.length) await admin.rpc("deleted_files_ack", { names: done });
  return done.length;
}

/** Hourly (instrumentation.ts): keep going while full batches come back. */
export async function sweepAllDeletedFiles() {
  for (let i = 0; i < 50; i++) if ((await sweepDeletedFiles()) < 200) return;
}
