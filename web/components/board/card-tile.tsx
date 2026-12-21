"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { format, isPast, differenceInHours } from "date-fns";
import { useCardLabels } from "@/lib/store/board-store";
import { deleteCard, updateCard } from "@/lib/mutations/board";
import type { Card } from "@/lib/types";
import { stopDrag } from "@/lib/stop-drag";
import { PencilIcon, TextIcon } from "@/components/icons";

function CardBody({ card }: { card: Card }) {
  const labels = useCardLabels(card.id);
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
      {card.cover_color ? <div className="-mx-3 -mt-2 mb-2 h-8 rounded-t-lg" style={{ background: card.cover_color }} /> : null}
      {labels.length ? (
        <div className="mb-1 flex flex-wrap gap-1">
          {labels.map((l) => (
            <span key={l.id} className="h-2 w-10 rounded-full" style={{ background: l.color }} title={l.name ?? ""} />
          ))}
        </div>
      ) : null}
      <div className="break-words text-sm">{card.title}</div>
      {due || card.description ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          {due ? <span className={`rounded px-1.5 py-0.5 ${dueClass}`}>{format(due, "d MMM")}</span> : null}
          {card.description ? <TextIcon className="text-slate-500" /> : null}
        </div>
      ) : null}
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
      className={`group relative cursor-pointer rounded-lg bg-white px-3 py-2 shadow-[0_1px_1px_rgba(9,30,66,0.25)] ring-trello transition-shadow hover:ring-2 dark:bg-slate-800 ${
        isDragging ? "opacity-40" : ""
      }`}
    >
      <CardBody card={card} />
      <button
        aria-label="Edit card"
        onClick={() => setEditing(true)}
        {...stopDrag}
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
      <CardBody card={card} />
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
