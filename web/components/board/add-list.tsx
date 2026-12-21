"use client";

import { useRef, useState } from "react";
import { useBoard } from "@/lib/store/board-store";
import { createList } from "@/lib/mutations/board";
import { PlusIcon, XIcon } from "@/components/icons";

export function AddListComposer() {
  const boardId = useBoard((s) => s.board.id);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const t = title.trim();
    if (!t) return;
    void createList(boardId, t);
    setTitle("");
    ref.current?.focus();
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex w-[272px] shrink-0 snap-center items-center gap-2 rounded-xl bg-white/25 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-white/35"
      >
        <PlusIcon /> Add another list
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="w-[272px] shrink-0 snap-center rounded-xl bg-list p-2 dark:bg-slate-900">
      <input
        ref={ref}
        autoFocus
        value={title}
        maxLength={200}
        placeholder="Enter list title…"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="input"
      />
      <div className="mt-1.5 flex items-center gap-1">
        <button type="submit" className="btn-primary">Add list</button>
        <button type="button" aria-label="Cancel" onClick={() => setOpen(false)} className="rounded p-1.5 hover:bg-slate-300/60 dark:hover:bg-slate-700">
          <XIcon />
        </button>
      </div>
    </form>
  );
}
