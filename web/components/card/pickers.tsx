"use client";

import { useState } from "react";
import { format } from "date-fns";
import { useShallow } from "zustand/react/shallow";
import { pairKey, sortedLists, useBoard, useLabels, useMembers, useSortedLists, memberName } from "@/lib/store/board-store";
import { createLabel, deleteLabel, LABEL_COLORS, toggleCardLabel, toggleCardMember, updateLabel, createChecklist } from "@/lib/mutations/card";
import { moveCardToList, updateCard } from "@/lib/mutations/board";
import { setCoverImage, isImage } from "@/lib/mutations/attachments";
import type { Card } from "@/lib/types";
import { Avatar } from "@/components/avatar";
import { PencilIcon } from "@/components/icons";

const Title = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-2 px-1 text-center text-xs font-semibold text-slate-500">{children}</div>
);

export function LabelsPicker({ cardId }: { cardId: string }) {
  const labels = useLabels();
  const selected = useBoard((s) => s.cardLabels);
  const [editing, setEditing] = useState<{ id?: string; name: string; color: string } | null>(null);

  if (editing) {
    return (
      <div>
        <Title>{editing.id ? "Edit label" : "Create label"}</Title>
        <div className="mb-2 h-8 rounded" style={{ background: editing.color }} />
        <input
          autoFocus
          className="input mb-2"
          placeholder="Name (optional)"
          value={editing.name}
          maxLength={60}
          onChange={(e) => setEditing({ ...editing, name: e.target.value })}
        />
        <div className="mb-3 grid grid-cols-8 gap-1">
          {LABEL_COLORS.map((c) => (
            <button
              key={c}
              aria-label={c}
              onClick={() => setEditing({ ...editing, color: c })}
              className={`h-6 rounded ${editing.color === c ? "ring-2 ring-trello ring-offset-1" : ""}`}
              style={{ background: c }}
            />
          ))}
        </div>
        <div className="flex gap-2">
          <button
            className="btn-primary"
            onClick={() => {
              const name = editing.name.trim() || null;
              if (editing.id) void updateLabel(editing.id, { name, color: editing.color });
              else void createLabel(name, editing.color);
              setEditing(null);
            }}
          >
            {editing.id ? "Save" : "Create"}
          </button>
          <button className="btn-subtle" onClick={() => setEditing(null)}>Back</button>
          {editing.id ? (
            <button
              className="btn-subtle ml-auto text-red-600"
              onClick={() => {
                if (confirm("Delete this label from every card?")) void deleteLabel(editing.id!);
                setEditing(null);
              }}
            >
              Delete
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div>
      <Title>Labels</Title>
      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {labels.map((l) => (
          <li key={l.id} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={!!selected[pairKey(cardId, l.id)]}
              onChange={() => toggleCardLabel(cardId, l.id)}
              className="h-4 w-4"
              aria-label={l.name ?? l.color}
            />
            <button
              onClick={() => toggleCardLabel(cardId, l.id)}
              className="h-8 flex-1 truncate rounded px-2 text-left text-sm font-medium text-slate-900 hover:brightness-95"
              style={{ background: l.color }}
            >
              {l.name}
            </button>
            <button aria-label="Edit label" className="rounded p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => setEditing({ id: l.id, name: l.name ?? "", color: l.color })}>
              <PencilIcon className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <button className="btn-subtle mt-2 w-full bg-slate-100 dark:bg-slate-700" onClick={() => setEditing({ name: "", color: LABEL_COLORS[0] })}>
        Create a new label
      </button>
    </div>
  );
}

export function MembersPicker({ cardId }: { cardId: string }) {
  const members = useMembers();
  const assigned = useBoard((s) => s.cardMembers);
  return (
    <div>
      <Title>Members</Title>
      <ul className="space-y-0.5">
        {members.map((m) => {
          const on = !!assigned[pairKey(cardId, m.user_id)];
          return (
            <li key={m.user_id}>
              <button className="menu-item flex items-center gap-2" onClick={() => toggleCardMember(cardId, m.user_id)}>
                <Avatar name={memberName(m)} url={m.profile?.avatar_url} size={24} />
                <span className="flex-1 truncate">{memberName(m)}</span>
                {on ? <span className="text-trello">✓</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function toLocalInput(iso: string | null) {
  return iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : "";
}

export function DatesPicker({ card, onDone }: { card: Card; onDone: () => void }) {
  const [value, setValue] = useState(() => toLocalInput(card.due_date) || format(new Date(Date.now() + 86400000), "yyyy-MM-dd'T'12:00"));
  return (
    <div>
      <Title>Due date</Title>
      <input type="datetime-local" className="input mb-3" value={value} onChange={(e) => setValue(e.target.value)} />
      <div className="flex gap-2">
        <button
          className="btn-primary"
          disabled={!value}
          onClick={() => {
            void updateCard(card.id, { due_date: new Date(value).toISOString() });
            onDone();
          }}
        >
          Save
        </button>
        {card.due_date ? (
          <button
            className="btn-subtle"
            onClick={() => {
              void updateCard(card.id, { due_date: null, due_complete: false });
              onDone();
            }}
          >
            Remove
          </button>
        ) : null}
      </div>
    </div>
  );
}

const COVER_COLORS = ["#4bce97", "#f5cd47", "#fea362", "#f87168", "#9f8fef", "#579dff", "#6cc3e0", "#94c748", "#e774bb", "#8590a2"];

export function CoverPicker({ card }: { card: Card }) {
  const images = useBoard(useShallow((s) => Object.values(s.attachments).filter((a) => a.card_id === card.id && isImage(a.mime))));
  return (
    <div>
      <Title>Cover</Title>
      <div className="mb-3 grid grid-cols-5 gap-1.5">
        {COVER_COLORS.map((c) => (
          <button
            key={c}
            aria-label={`Cover ${c}`}
            onClick={() => updateCard(card.id, { cover_color: c, cover_attachment_id: null })}
            className={`h-8 rounded ${card.cover_color === c ? "ring-2 ring-trello ring-offset-1" : ""}`}
            style={{ background: c }}
          />
        ))}
      </div>
      {images.length ? (
        <>
          <div className="mb-1 text-xs font-semibold text-slate-500">Attachments</div>
          <div className="mb-3 grid grid-cols-3 gap-1.5">
            {images.map((a) => (
              <button
                key={a.id}
                onClick={() => setCoverImage(card.id, a.id)}
                className={`h-12 rounded bg-cover bg-center ${card.cover_attachment_id === a.id ? "ring-2 ring-trello ring-offset-1" : ""}`}
                style={{ backgroundImage: `url(/api/attachments/${a.id})` }}
                aria-label={a.filename}
              />
            ))}
          </div>
        </>
      ) : null}
      {card.cover_color || card.cover_attachment_id ? (
        <button className="btn-subtle w-full bg-slate-100 dark:bg-slate-700" onClick={() => updateCard(card.id, { cover_color: null, cover_attachment_id: null })}>
          Remove cover
        </button>
      ) : null}
    </div>
  );
}

export function MovePicker({ card, onDone }: { card: Card; onDone: () => void }) {
  const lists = useSortedLists();
  const [target, setTarget] = useState(card.list_id);
  return (
    <div>
      <Title>Move card</Title>
      <select className="input mb-3" value={target} onChange={(e) => setTarget(e.target.value)}>
        {lists.map((l) => (
          <option key={l.id} value={l.id}>
            {l.title}
            {l.id === card.list_id ? " (current)" : ""}
          </option>
        ))}
      </select>
      <button
        className="btn-primary"
        onClick={() => {
          if (target !== card.list_id && sortedLists().some((l) => l.id === target)) void moveCardToList(card.id, target);
          onDone();
        }}
      >
        Move
      </button>
    </div>
  );
}

export function ChecklistAdder({ cardId, onDone }: { cardId: string; onDone: () => void }) {
  const [title, setTitle] = useState("Checklist");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) void createChecklist(cardId, title.trim());
        onDone();
      }}
    >
      <Title>Add checklist</Title>
      <input autoFocus className="input mb-3" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
      <button type="submit" className="btn-primary">Add</button>
    </form>
  );
}
