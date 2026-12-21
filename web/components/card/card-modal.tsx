"use client";

/* eslint-disable @next/next/no-img-element -- authenticated same-origin route */
import { useRef, useState } from "react";
import { format, isPast, differenceInHours } from "date-fns";
import { useBoard, useCardLabels, useCardMemberIds, useCardViewers, useChecklists, memberName } from "@/lib/store/board-store";
import { deleteCard, updateCard } from "@/lib/mutations/board";
import { attachmentUrl, uploadAttachments } from "@/lib/mutations/attachments";
import { closeCard } from "@/lib/card-url";
import { Modal } from "@/components/modal";
import { Popover } from "@/components/popover";
import { Avatar } from "@/components/avatar";
import {
  ArchiveIcon,
  CheckSquareIcon,
  ClockIcon,
  ImageIcon,
  MoveIcon,
  PaperclipIcon,
  RestoreIcon,
  TagIcon,
  TextIcon,
  TrashIcon,
  UserIcon,
} from "@/components/icons";
import { ChecklistAdder, CoverPicker, DatesPicker, LabelsPicker, MembersPicker, MovePicker } from "./pickers";
import { ChecklistBlock } from "./checklist";
import { CompleteToggle } from "./complete-toggle";
import { ImageLightbox } from "@/components/image-lightbox";
import { AttachmentsSection } from "./attachments-section";
import { CommentsSection } from "./comments-section";

type PopKey = "labels" | "members" | "dates" | "checklist" | "cover" | "move" | null;

function SideButton({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded bg-slate-100 px-3 py-1.5 text-left text-sm font-medium hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 ${
        danger ? "text-red-600" : "text-slate-700 dark:text-slate-200"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

export function CardModal({ cardId }: { cardId: string }) {
  const card = useBoard((s) => s.cards[cardId]);
  const list = useBoard((s) => s.lists[card.list_id]);
  const members = useBoard((s) => s.members);
  const labels = useCardLabels(cardId);
  const memberIds = useCardMemberIds(cardId);
  const checklists = useChecklists(cardId);
  const viewers = useCardViewers(cardId);
  const [pop, setPop] = useState<PopKey>(null);
  const [zoomSrc, setZoomSrc] = useState<{ src: string; alt: string } | null>(null);
  const coverName = useBoard((s) =>
    card.cover_attachment_id ? (s.attachments[card.cover_attachment_id]?.filename ?? "Cover") : "Cover",
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState(card.title);
  // adopt remote renames (realtime) — derived-state pattern
  const [seenTitle, setSeenTitle] = useState(card.title);
  if (card.title !== seenTitle) {
    setSeenTitle(card.title);
    setTitle(card.title);
  }
  const [descDraft, setDescDraft] = useState<string | null>(null);

  const close = () => setPop(null);
  const toggle = (k: PopKey) => setPop((p) => (p === k ? null : k));

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    await uploadAttachments(card.id, files);
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  const due = card.due_date ? new Date(card.due_date) : null;
  const dueStatus = !due
    ? null
    : card.due_complete
      ? { text: "Complete", cls: "bg-green-600 text-white" }
      : isPast(due)
        ? { text: "Overdue", cls: "bg-red-600 text-white" }
        : differenceInHours(due, new Date()) < 24
          ? { text: "Due soon", cls: "bg-amber-400 text-slate-900" }
          : null;

  return (
    <Modal onClose={closeCard} wide>
      {card.cover_attachment_id ? (
        <button
          type="button"
          aria-label="View cover image"
          onClick={() => setZoomSrc({ src: attachmentUrl(card.cover_attachment_id!), alt: coverName })}
          className="group/cover -mx-5 -mt-14 mb-4 flex h-40 w-[calc(100%+2.5rem)] cursor-zoom-in items-center justify-center overflow-hidden bg-slate-200 sm:rounded-t-lg dark:bg-slate-800"
        >
          <img
            src={attachmentUrl(card.cover_attachment_id)}
            alt=""
            className="h-full object-contain transition-transform duration-200 group-hover/cover:scale-105"
          />
        </button>
      ) : card.cover_color ? (
        <div className="-mx-5 -mt-14 mb-4 h-24 sm:rounded-t-lg" style={{ background: card.cover_color }} />
      ) : null}

      {card.archived_at ? (
        <div className="-mx-5 mb-4 flex items-center gap-2 bg-amber-100 px-5 py-2 text-sm text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
          <ArchiveIcon /> This card is archived.
        </div>
      ) : null}

      {/* Title */}
      <div className="mb-4 pr-8">
        <div className="flex items-start gap-2">
        <span className="flex h-9 items-center">
          <CompleteToggle cardId={card.id} completed={card.completed} size={20} />
        </span>
        <textarea
          value={title}
          rows={1}
          maxLength={500}
          aria-label="Card title"
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))}
          onBlur={() => {
            const t = title.trim();
            if (t && t !== card.title) void updateCard(card.id, { title: t });
            else setTitle(card.title);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
          className="w-full resize-none rounded border-0 bg-transparent px-1 text-xl font-semibold outline-none focus:bg-white focus:ring-2 focus:ring-trello dark:focus:bg-slate-800"
        />
        </div>
        <div className="flex flex-wrap items-center gap-2 px-1 text-sm text-slate-500">
          <span>
            in list <span className="font-medium underline">{list?.title ?? "?"}</span>
          </span>
          {viewers.length ? (
            <span className="flex items-center gap-1.5 rounded-full bg-trello/10 px-2 py-0.5 text-xs text-trello">
              <span className="flex -space-x-1">
                {viewers.slice(0, 4).map((v) => (
                  <Avatar key={v.user_id} name={v.name} url={v.avatar_url} size={18} />
                ))}
              </span>
              also viewing
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-6 sm:flex-row">
        {/* Main column */}
        <div className="min-w-0 flex-1">
          {labels.length || memberIds.length || due ? (
            <div className="mb-6 flex flex-wrap gap-x-6 gap-y-3">
              {memberIds.length ? (
                <div>
                  <div className="mb-1 text-xs font-semibold text-slate-500">Members</div>
                  <div className="flex flex-wrap gap-1">
                    {memberIds.map((id) => (
                      <Avatar key={id} name={memberName(members[id])} url={members[id]?.profile?.avatar_url} size={32} />
                    ))}
                  </div>
                </div>
              ) : null}
              {labels.length ? (
                <div>
                  <div className="mb-1 text-xs font-semibold text-slate-500">Labels</div>
                  <div className="flex flex-wrap gap-1">
                    {labels.map((l) => (
                      <button
                        key={l.id}
                        onClick={() => toggle("labels")}
                        className="h-8 min-w-12 rounded px-3 text-sm font-medium text-slate-900"
                        style={{ background: l.color }}
                      >
                        {l.name}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {due ? (
                <div>
                  <div className="mb-1 text-xs font-semibold text-slate-500">Due date</div>
                  <div className="flex items-center gap-2 rounded bg-slate-100 px-2 py-1 text-sm dark:bg-slate-800">
                    <input
                      type="checkbox"
                      checked={card.due_complete}
                      aria-label="Mark due date complete"
                      onChange={(e) => updateCard(card.id, { due_complete: e.target.checked })}
                    />
                    <button onClick={() => toggle("dates")}>{format(due, "d MMM yyyy, HH:mm")}</button>
                    {dueStatus ? <span className={`rounded px-1.5 text-xs ${dueStatus.cls}`}>{dueStatus.text}</span> : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Description */}
          <section className="mb-6">
            <div className="mb-2 flex items-center gap-2">
              <TextIcon className="h-5 w-5 text-slate-500" />
              <h3 className="flex-1 font-semibold">Description</h3>
              {card.description && descDraft === null ? (
                <button className="btn-subtle bg-slate-100 text-xs dark:bg-slate-800" onClick={() => setDescDraft(card.description ?? "")}>
                  Edit
                </button>
              ) : null}
            </div>
            {descDraft !== null ? (
              <div>
                <textarea
                  autoFocus
                  rows={6}
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setDescDraft(null);
                    }
                  }}
                  placeholder="Add a more detailed description…"
                  className="input"
                />
                <div className="mt-1 flex gap-1">
                  <button
                    className="btn-primary"
                    onClick={() => {
                      const v = descDraft.trim();
                      if (v !== (card.description ?? "")) void updateCard(card.id, { description: v || null });
                      setDescDraft(null);
                    }}
                  >
                    Save
                  </button>
                  <button className="btn-subtle" onClick={() => setDescDraft(null)}>Cancel</button>
                </div>
              </div>
            ) : card.description ? (
              <div
                className="cursor-pointer whitespace-pre-wrap break-words text-sm"
                onClick={(e) => (e.target as HTMLElement).tagName !== "A" && setDescDraft(card.description ?? "")}
              >
                <Linkified text={card.description} />
              </div>
            ) : (
              <button
                className="block h-14 w-full rounded bg-slate-100 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                onClick={() => setDescDraft("")}
              >
                Add a more detailed description…
              </button>
            )}
          </section>

          <AttachmentsSection card={card} onAdd={() => fileRef.current?.click()} onView={(src, alt) => setZoomSrc({ src, alt })} />

          {checklists.map((c) => (
            <ChecklistBlock key={c.id} checklist={c} />
          ))}

          <CommentsSection cardId={card.id} />
        </div>

        {/* Sidebar */}
        <aside className="w-full shrink-0 space-y-1.5 sm:w-44">
          <div className="mb-1 text-xs font-semibold text-slate-500">Add to card</div>
          <div className="relative">
            <SideButton icon={<UserIcon />} label="Members" onClick={() => toggle("members")} />
            <Popover open={pop === "members"} onClose={close} align="right"><MembersPicker cardId={card.id} /></Popover>
          </div>
          <div className="relative">
            <SideButton icon={<TagIcon />} label="Labels" onClick={() => toggle("labels")} />
            <Popover open={pop === "labels"} onClose={close} align="right" className="w-72"><LabelsPicker cardId={card.id} /></Popover>
          </div>
          <div className="relative">
            <SideButton icon={<CheckSquareIcon />} label="Checklist" onClick={() => toggle("checklist")} />
            <Popover open={pop === "checklist"} onClose={close} align="right"><ChecklistAdder cardId={card.id} onDone={close} /></Popover>
          </div>
          <div className="relative">
            <SideButton icon={<ClockIcon />} label="Dates" onClick={() => toggle("dates")} />
            <Popover open={pop === "dates"} onClose={close} align="right"><DatesPicker card={card} onDone={close} /></Popover>
          </div>
          <SideButton
            icon={<PaperclipIcon />}
            label={uploading ? "Uploading…" : "Attachment"}
            onClick={() => fileRef.current?.click()}
          />
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
          <div className="relative">
            <SideButton icon={<ImageIcon />} label="Cover" onClick={() => toggle("cover")} />
            <Popover open={pop === "cover"} onClose={close} align="right"><CoverPicker card={card} /></Popover>
          </div>

          <div className="mb-1 pt-3 text-xs font-semibold text-slate-500">Actions</div>
          <div className="relative">
            <SideButton icon={<MoveIcon />} label="Move" onClick={() => toggle("move")} />
            <Popover open={pop === "move"} onClose={close} align="right"><MovePicker card={card} onDone={close} /></Popover>
          </div>
          {card.archived_at ? (
            <>
              <SideButton icon={<RestoreIcon />} label="Send to board" onClick={() => updateCard(card.id, { archived_at: null })} />
              <SideButton
                icon={<TrashIcon />}
                label="Delete"
                danger
                onClick={() => {
                  if (!confirm("Delete this card permanently?")) return;
                  closeCard();
                  void deleteCard(card.id);
                }}
              />
            </>
          ) : (
            <SideButton icon={<ArchiveIcon />} label="Archive" onClick={() => updateCard(card.id, { archived_at: new Date().toISOString() })} />
          )}
        </aside>
      </div>
      {zoomSrc ? <ImageLightbox src={zoomSrc.src} alt={zoomSrc.alt} onClose={() => setZoomSrc(null)} /> : null}
    </Modal>
  );
}

function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-trello underline">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}
