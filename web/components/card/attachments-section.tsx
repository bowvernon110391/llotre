"use client";

/* eslint-disable @next/next/no-img-element -- authenticated same-origin route */
import { formatDistanceToNow } from "date-fns";
import { useAttachments } from "@/lib/store/board-store";
import { attachmentUrl, deleteAttachment, formatBytes, isImage, setCoverImage } from "@/lib/mutations/attachments";
import type { Card } from "@/lib/types";
import { PaperclipIcon } from "@/components/icons";

export function AttachmentsSection({
  card,
  onAdd,
  onView,
}: {
  card: Card;
  onAdd: () => void;
  onView: (src: string, alt: string) => void;
}) {
  const attachments = useAttachments(card.id);
  if (!attachments.length) return null;

  return (
    <section className="mb-6">
      <div className="mb-2 flex items-center gap-2">
        <PaperclipIcon className="h-5 w-5 text-slate-500" />
        <h3 className="flex-1 font-semibold">Attachments</h3>
        <button className="btn-subtle bg-slate-100 text-xs dark:bg-slate-800" onClick={onAdd}>Add</button>
      </div>
      <ul className="space-y-2">
        {attachments.map((a) => {
          const img = isImage(a.mime);
          const isCover = card.cover_attachment_id === a.id;
          return (
            <li key={a.id} className="flex gap-3 rounded p-1 hover:bg-slate-50 dark:hover:bg-slate-800/60">
              <a
                href={attachmentUrl(a.id)}
                target={img ? "_blank" : undefined}
                rel="noreferrer"
                onClick={(e) => {
                  if (!img) return;
                  e.preventDefault();
                  onView(attachmentUrl(a.id), a.filename);
                }}
                className="flex h-16 w-24 cursor-zoom-in shrink-0 items-center justify-center overflow-hidden rounded bg-slate-200 text-xs font-semibold uppercase text-slate-500 dark:bg-slate-700"
              >
                {img ? (
                  <img src={attachmentUrl(a.id)} alt={a.filename} className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  (a.filename.split(".").pop() ?? "file").slice(0, 5)
                )}
              </a>
              <div className="min-w-0 flex-1 text-sm">
                <a href={attachmentUrl(a.id)} target={img ? "_blank" : undefined} rel="noreferrer" className="block truncate font-medium hover:underline">
                  {a.filename}
                </a>
                <div className="text-xs text-slate-500">
                  Added {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })} · {formatBytes(a.size_bytes)}
                  {isCover ? " · cover" : ""}
                </div>
                <div className="mt-1 flex gap-3 text-xs">
                  {img ? (
                    <button className="text-slate-600 underline dark:text-slate-300" onClick={() => setCoverImage(card.id, isCover ? null : a.id)}>
                      {isCover ? "Remove cover" : "Make cover"}
                    </button>
                  ) : null}
                  <button
                    className="text-red-600 underline"
                    onClick={() => confirm(`Delete ${a.filename}?`) && deleteAttachment(a.id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
