"use client";

import { boardState } from "@/lib/store/board-store";
import { toast } from "@/lib/toast";
import type { Attachment } from "@/lib/types";
import { blockIfReadOnly, updateCard } from "./board";

export const MAX_UPLOAD_MB = 10;

/** Uploads files to the card; returns the attachments that were created. */
export async function uploadAttachments(cardId: string, files: FileList | File[]): Promise<Attachment[]> {
  const done: Attachment[] = [];
  if (blockIfReadOnly()) return done;
  for (const file of Array.from(files)) {
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      toast(`${file.name} is larger than ${MAX_UPLOAD_MB} MB`, "error");
      continue;
    }
    const form = new FormData();
    form.set("card_id", cardId);
    form.set("file", file);
    const res = await fetch("/api/attachments", { method: "POST", body: form }).catch(() => null);
    if (!res) {
      toast(`Upload failed (${file.name}): network error`, "error");
      continue;
    }
    const body = (await res.json().catch(() => ({}))) as Attachment & { error?: string };
    if (!res.ok) {
      toast(`Upload failed (${file.name}): ${body.error ?? res.statusText}`, "error");
      continue;
    }
    boardState().applyPatch({ table: "attachments", operation: "INSERT", record: body });
    done.push(body);
  }
  return done;
}

export async function deleteAttachment(id: string) {
  if (blockIfReadOnly()) return;
  const s = boardState();
  const before = s.attachments[id];
  if (!before) return;
  const coverOf = Object.values(s.cards).filter((c) => c.cover_attachment_id === id);
  s.applyPatch({ table: "attachments", operation: "DELETE", old_record: before });
  coverOf.forEach((c) => s.applyPatch({ table: "cards", operation: "UPDATE", record: { id: c.id, cover_attachment_id: null } }));
  const res = await fetch(`/api/attachments/${id}`, { method: "DELETE" }).catch(() => null);
  if (!res?.ok) {
    s.applyPatch({ table: "attachments", operation: "INSERT", record: before });
    coverOf.forEach((c) => s.applyPatch({ table: "cards", operation: "UPDATE", record: { id: c.id, cover_attachment_id: id } }));
    toast("Couldn't delete attachment", "error");
  }
}

export function setCoverImage(cardId: string, attachmentId: string | null) {
  return updateCard(cardId, { cover_attachment_id: attachmentId, ...(attachmentId ? { cover_color: null } : {}) });
}

export const attachmentUrl = (id: string) => `/api/attachments/${id}`;
export const isImage = (mime: string) => /^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(mime);

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
