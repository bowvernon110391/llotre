"use client";

import { useRef, useState } from "react";
import { createCard } from "@/lib/mutations/board";
import { PlusIcon, XIcon } from "@/components/icons";

export function AddCardComposer({
  listId,
  atTop = false,
  open: initiallyOpen = false,
  onDone,
}: {
  listId: string;
  atTop?: boolean;
  open?: boolean;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [title, setTitle] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  function close() {
    setOpen(false);
    setTitle("");
    onDone?.();
  }

  function submit() {
    const t = title.trim();
    if (!t) return close();
    void createCard(listId, t, atTop);
    setTitle("");
    ref.current?.focus(); // keep composing, Trello-style
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="m-2 mt-1 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-sm text-slate-600 hover:bg-slate-300/60 dark:text-slate-400 dark:hover:bg-slate-700"
      >
        <PlusIcon /> Add a card
      </button>
    );
  }

  return (
    <div className="p-2 pt-1">
      <textarea
        ref={ref}
        autoFocus
        rows={2}
        value={title}
        maxLength={500}
        placeholder="Enter a title for this card…"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
          if (e.key === "Escape") close();
        }}
        onBlur={() => !title.trim() && close()}
        className="input resize-none shadow-sm"
      />
      <div className="mt-1.5 flex items-center gap-1">
        <button onMouseDown={(e) => e.preventDefault()} onClick={submit} className="btn-primary">
          Add card
        </button>
        <button aria-label="Cancel" onClick={close} className="rounded p-1.5 hover:bg-slate-300/60 dark:hover:bg-slate-700">
          <XIcon />
        </button>
      </div>
    </div>
  );
}
