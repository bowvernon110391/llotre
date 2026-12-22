"use client";

import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";

const QUERY_RE = /(^|\s)@([^\s@]{0,30})$/;

export type Person = { id: string; name: string; email?: string; avatar_url?: string | null };

/**
 * `@` picker for a plain textarea. Call `track` on change/select, `onKeyDown` first in the key
 * handler (true = handled), and render `popup` next to the textarea in a `relative` box.
 */
export function useMentionPicker({
  people,
  onPick,
  placement = "bottom",
}: {
  people: Person[];
  /** New text, where the caret goes, and who was picked. */
  onPick: (text: string, caret: number, person: { name: string; userId: string }) => void;
  placement?: "top" | "bottom";
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [at, setAt] = useState({ text: "", caret: 0 });

  const matches = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return people
      .filter((p) => p.name.toLowerCase().includes(q) || (p.email ?? "").toLowerCase().includes(q))
      .slice(0, 6);
  }, [people, query]);
  const open = query !== null && matches.length > 0;

  function track(el: HTMLTextAreaElement) {
    const m = QUERY_RE.exec(el.value.slice(0, el.selectionStart));
    setQuery(m ? m[2] : null);
    setIndex(0);
    setAt({ text: el.value, caret: el.selectionStart });
  }

  function pick(i: number) {
    const p = matches[i];
    if (!p) return;
    const name = p.name.replace(/[[\]]/g, "");
    const before = at.text.slice(0, at.caret).replace(/@([^\s@]{0,30})$/, () => `@${name} `);
    setQuery(null);
    onPick(before + at.text.slice(at.caret), before.length, { name, userId: p.id });
  }

  function onKeyDown(e: React.KeyboardEvent): boolean {
    if (!open) return false;
    if (e.key === "ArrowDown") setIndex((i) => (i + 1) % matches.length);
    else if (e.key === "ArrowUp") setIndex((i) => (i - 1 + matches.length) % matches.length);
    else if (e.key === "Enter" || e.key === "Tab") pick(index);
    else if (e.key === "Escape") setQuery(null);
    else return false;
    e.preventDefault();
    return true;
  }

  const popup = open ? (
    <ul
      role="listbox"
      className={`suggestion-pop absolute left-0 z-40 w-64 p-1 ${placement === "top" ? "bottom-full mb-1" : "top-full mt-1"}`}
    >
      {matches.map((p, i) => (
        <li key={p.id}>
          <button
            type="button"
            role="option"
            aria-selected={i === index}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setIndex(i)}
            onClick={() => pick(i)}
            className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm ${
              i === index ? "bg-trello/10" : "hover:bg-slate-100 dark:hover:bg-slate-700"
            }`}
          >
            <Avatar name={p.name} url={p.avatar_url} size={20} />
            <span className="truncate">{p.name}</span>
          </button>
        </li>
      ))}
    </ul>
  ) : null;

  return { track, close: () => setQuery(null), onKeyDown, popup };
}
