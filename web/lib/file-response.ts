import "server-only";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { filePath, isInlineImage } from "@/lib/attachments";

/** Stream a stored upload: raster images inline, everything else as a download. */
export async function fileResponse(row: { filename: string; stored_name: string; mime: string }) {
  const p = filePath(row.stored_name);
  const info = await stat(p).catch(() => null);
  if (!info) return new Response("File missing", { status: 410 });

  const inline = isInlineImage(row.mime);
  const encoded = encodeURIComponent(row.filename);
  const ascii = row.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return new Response(Readable.toWeb(createReadStream(p)) as ReadableStream, {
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
