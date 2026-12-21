"use client";

import { useState } from "react";
import { useChecklistItems } from "@/lib/store/board-store";
import { addChecklistItem, deleteChecklist, deleteChecklistItem, renameChecklist, updateChecklistItem } from "@/lib/mutations/card";
import type { Checklist } from "@/lib/types";
import { InlineEdit } from "@/components/inline-edit";
import { CheckSquareIcon, XIcon } from "@/components/icons";

export function ChecklistBlock({ checklist }: { checklist: Checklist }) {
  const items = useChecklistItems(checklist.id);
  const [hideDone, setHideDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");

  const done = items.filter((i) => i.completed).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const shown = hideDone ? items.filter((i) => !i.completed) : items;

  function submit() {
    const t = text.trim();
    if (!t) return setAdding(false);
    void addChecklistItem(checklist.id, t);
    setText("");
  }

  return (
    <section className="mb-6">
      <div className="mb-2 flex items-center gap-2">
        <CheckSquareIcon className="h-5 w-5 text-slate-500" />
        <InlineEdit
          value={checklist.title}
          onSave={(t) => renameChecklist(checklist.id, t)}
          ariaLabel="Checklist title"
          className="min-w-0 flex-1 rounded px-1 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          inputClassName="input flex-1 font-semibold"
        />
        {done ? (
          <button className="btn-subtle bg-slate-100 text-xs dark:bg-slate-800" onClick={() => setHideDone((h) => !h)}>
            {hideDone ? `Show checked items (${done})` : "Hide checked items"}
          </button>
        ) : null}
        <button
          className="btn-subtle bg-slate-100 text-xs dark:bg-slate-800"
          onClick={() => confirm(`Delete checklist "${checklist.title}"?`) && deleteChecklist(checklist.id)}
        >
          Delete
        </button>
      </div>
      <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
        <span className="w-8 text-right">{pct}%</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div className={`h-full transition-all ${pct === 100 ? "bg-green-600" : "bg-trello"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ul className="space-y-0.5">
        {shown.map((i) => (
          <li key={i.id} className="group flex items-center gap-2 rounded px-1 hover:bg-slate-100 dark:hover:bg-slate-800">
            <input
              type="checkbox"
              checked={i.completed}
              onChange={(e) => updateChecklistItem(i.id, { completed: e.target.checked })}
              className="h-4 w-4 shrink-0"
              aria-label={i.text}
            />
            <InlineEdit
              value={i.text}
              maxLength={1000}
              onSave={(t) => updateChecklistItem(i.id, { text: t })}
              ariaLabel="Checklist item"
              className={`min-w-0 flex-1 whitespace-normal py-1 text-sm ${i.completed ? "text-slate-500 line-through" : ""}`}
              inputClassName="input flex-1"
            />
            <button aria-label="Delete item" onClick={() => deleteChecklistItem(i.id)} className="rounded p-1 opacity-0 hover:bg-slate-200 group-hover:opacity-100 dark:hover:bg-slate-700">
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="mt-2 pl-7">
          <textarea
            autoFocus
            rows={2}
            value={text}
            maxLength={1000}
            placeholder="Add an item"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
              if (e.key === "Escape") setAdding(false);
            }}
            className="input resize-none"
          />
          <div className="mt-1 flex gap-1">
            <button className="btn-primary" onMouseDown={(e) => e.preventDefault()} onClick={submit}>Add</button>
            <button className="btn-subtle" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className="btn-subtle ml-7 mt-2 bg-slate-100 dark:bg-slate-800" onClick={() => setAdding(true)}>
          Add an item
        </button>
      )}
    </section>
  );
}
