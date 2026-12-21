"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { format, isPast, differenceInHours } from "date-fns";
import { useBoard, useCardBadges, useCardLabels, useCardMemberIds, useCardViewers, useMyOpenItemCount, memberName } from "@/lib/store/board-store";
import { deleteCard, updateCard } from "@/lib/mutations/board";
import { attachmentUrl } from "@/lib/mutations/attachments";
import { dragClock, openCard } from "@/lib/card-url";
import type { Card } from "@/lib/types";
import { stopDrag } from "@/lib/stop-drag";
import { Avatar } from "@/components/avatar";
import { CheckSquareIcon, ClockIcon, CommentIcon, PaperclipIcon, PencilIcon, TextIcon } from "@/components/icons";
import { CompleteToggle } from "@/components/card/complete-toggle";
import { TileChecklists, toggleChecklistExpanded, useChecklistExpanded } from "./tile-checklists";

function CardBody({ card, interactive = true }: { card: Card; interactive?: boolean }) {
  const labels = useCardLabels(card.id);
  const memberIds = useCardMemberIds(card.id);
  const members = useBoard((s) => s.members);
  const [done, total, comments, attachments] = useCardBadges(card.id);
  const viewers = useCardViewers(card.id);
  const mine = useMyOpenItemCount(card.id);
  const expanded = useChecklistExpanded(card.id);
  const due = card.due_date ? new Date(card.due_date) : null;
  const dueClass = !due
    ? ""
    : card.due_complete
      ? "bg-green-600 text-white"
      : isPast(due)
        ? "bg-red-600 text-white"
        : differenceInHours(due, new Date()) < 24
          ? "bg-amber-400 text-slate-900"
          : "text-slate-600 dark:text-slate-300";

  return (
    <>
      {card.cover_attachment_id ? (
        // eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin route
        <img
          src={attachmentUrl(card.cover_attachment_id)}
          alt=""
          loading="lazy"
          draggable={false}
          className="-mx-3 -mt-2 mb-2 block max-h-40 w-[calc(100%+1.5rem)] max-w-none rounded-t-lg object-cover"
        />
      ) : card.cover_color ? (
        <div className="-mx-3 -mt-2 mb-2 h-8 rounded-t-lg" style={{ background: card.cover_color }} />
      ) : null}
      {labels.length ? (
        <div className="mb-1 flex flex-wrap gap-1">
          {labels.map((l) => (
            <span key={l.id} className="h-2 w-10 rounded-full" style={{ background: l.color }} title={l.name ?? ""} />
          ))}
        </div>
      ) : null}
      <div className="flex items-start gap-1.5 text-sm">
        <span className="flex h-5 items-center">
          <CompleteToggle cardId={card.id} completed={card.completed} reveal interactive={interactive} />
        </span>
        <span className="min-w-0 break-words">{card.title}</span>
      </div>
      {viewers.length ? (
        <div className="mt-1 flex items-center gap-1 text-[11px] text-trello" title={viewers.map((v) => v.name).join(", ") + " viewing"}>
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-trello" />
          {viewers.length === 1 ? `${viewers[0].name.split(" ")[0]} is viewing` : `${viewers.length} viewing`}
        </div>
      ) : null}
      {due || card.description || total || comments || attachments || memberIds.length ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
          {due ? (
            <span className={`flex items-center gap-1 rounded px-1.5 py-0.5 ${dueClass}`}>
              <ClockIcon className="h-3.5 w-3.5" />
              {format(due, "d MMM yyyy")}
            </span>
          ) : null}
          {card.description ? <TextIcon className="h-3.5 w-3.5" /> : null}
          {comments ? (
            <span className="flex items-center gap-1">
              <CommentIcon className="h-3.5 w-3.5" />
              {comments}
            </span>
          ) : null}
          {attachments ? (
            <span className="flex items-center gap-1">
              <PaperclipIcon className="h-3.5 w-3.5" />
              {attachments}
            </span>
          ) : null}
          {total ? (
            interactive ? (
              <button
                type="button"
                aria-expanded={expanded}
                aria-label={`Checklist ${done} of ${total} done — ${expanded ? "hide" : "show"} items`}
                title={expanded ? "Hide checklist" : "Show checklist"}
                {...stopDrag}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleChecklistExpanded(card.id);
                }}
                className={`flex items-center gap-1 rounded px-1 py-0.5 transition ${
                  done === total
                    ? "bg-green-600 text-white hover:bg-green-700"
                    : expanded
                      ? "bg-slate-200 dark:bg-slate-700"
                      : "hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                <CheckSquareIcon className="h-3.5 w-3.5" />
                {done}/{total}
              </button>
            ) : (
              <span className={`flex items-center gap-1 rounded px-1 py-0.5 ${done === total ? "bg-green-600 text-white" : ""}`}>
                <CheckSquareIcon className="h-3.5 w-3.5" />
                {done}/{total}
              </span>
            )
          ) : null}
          {mine ? (
            <span
              className="rounded bg-trello/15 px-1.5 py-0.5 font-medium text-trello dark:text-sky-300"
              title={`${mine} open checklist item${mine === 1 ? "" : "s"} assigned to you`}
            >
              {mine} for you
            </span>
          ) : null}
          {memberIds.length ? (
            <span className="ml-auto flex -space-x-1">
              {memberIds.slice(0, 4).map((id) => (
                <Avatar key={id} name={memberName(members[id])} url={members[id]?.profile?.avatar_url} size={22} />
              ))}
            </span>
          ) : null}
        </div>
      ) : null}
      {interactive && total && expanded ? <TileChecklists cardId={card.id} /> : null}
    </>
  );
}

export function CardTile({ card }: { card: Card }) {
  const [editing, setEditing] = useState(false);
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: `card:${card.id}`,
    disabled: editing,
  });

  if (editing) return <CardQuickEdit card={card} onDone={() => setEditing(false)} />;

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={() => {
        if (Date.now() - dragClock.lastEnd > 250) openCard(card.id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") openCard(card.id);
        else listeners?.onKeyDown?.(e);
      }}
      className={`group relative cursor-pointer rounded-lg bg-white px-3 py-2 shadow-[0_1px_1px_rgba(9,30,66,0.25)] ring-trello transition-shadow hover:ring-2 dark:bg-slate-800 ${
        isDragging ? "opacity-40" : ""
      }`}
    >
      <CardBody card={card} />
      <button
        aria-label="Edit card"
        {...stopDrag}
        onClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        className="absolute right-1 top-1 rounded-full bg-white p-1.5 opacity-0 shadow hover:bg-slate-100 group-hover:opacity-100 focus:opacity-100 dark:bg-slate-700"
      >
        <PencilIcon className="h-3.5 w-3.5" />
      </button>
    </article>
  );
}

/** Presentational copy for the DragOverlay. */
export function CardPreview({ card, flat = false }: { card: Card; flat?: boolean }) {
  return (
    <article
      className={`rounded-lg bg-white px-3 py-2 text-slate-800 dark:bg-slate-800 dark:text-slate-100 ${
        flat ? "shadow-[0_1px_1px_rgba(9,30,66,0.25)]" : "w-[256px] rotate-3 cursor-grabbing shadow-xl"
      }`}
    >
      <CardBody card={card} interactive={false} />
    </article>
  );
}

function CardQuickEdit({ card, onDone }: { card: Card; onDone: () => void }) {
  const [title, setTitle] = useState(card.title);

  function save() {
    const t = title.trim();
    if (t && t !== card.title) void updateCard(card.id, { title: t });
    onDone();
  }

  return (
    <div className="rounded-lg bg-white p-2 shadow-lg ring-2 ring-trello dark:bg-slate-800">
      <textarea
        autoFocus
        value={title}
        maxLength={500}
        onChange={(e) => setTitle(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            save();
          }
          if (e.key === "Escape") onDone();
        }}
        rows={3}
        className="input resize-none"
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button onClick={save} className="btn-primary">Save</button>
        <button
          onClick={() => {
            void updateCard(card.id, { archived_at: new Date().toISOString() });
            onDone();
          }}
          className="btn-subtle"
        >
          Archive
        </button>
        <button
          onClick={() => {
            if (confirm("Delete this card? This can't be undone.")) void deleteCard(card.id);
            onDone();
          }}
          className="btn-subtle text-red-600"
        >
          Delete
        </button>
        <button onClick={onDone} className="btn-subtle ml-auto">Cancel</button>
      </div>
    </div>
  );
}
