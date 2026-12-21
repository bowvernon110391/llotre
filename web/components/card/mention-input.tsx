"use client";

import { useRef, useState } from "react";
import { useMembers, memberName } from "@/lib/store/board-store";
import { Avatar } from "@/components/avatar";
import { parseBody } from "@/lib/mentions";

export type Picked = { name: string; userId: string };

/**
 * Textarea with an @-mention picker over board members.
 * Typing "@" (at start or after whitespace) opens the list; ↑/↓ + Enter/Tab picks,
 * Escape closes. The parent keeps the plain text and the `picked` list; `toMarkup`
 * converts on save.
 */
export function MentionInput({
  value,
  onChange,
  picked,
  onPick,
  onSubmit,
  onCancel,
  rows = 3,
  autoFocus,
  placeholder,
  onFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  picked: Picked[];
  onPick: (p: Picked[]) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  rows?: number;
  autoFocus?: boolean;
  placeholder?: string;
  onFocus?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const members = useMembers();
  const [query, setQuery] = useState<{ start: number; text: string } | null>(null);
  const [index, setIndex] = useState(0);

  const matches = query
    ? members
        .filter((m) => {
          const q = query.text.toLowerCase();
          return memberName(m).toLowerCase().includes(q) || (m.profile?.email ?? "").toLowerCase().startsWith(q);
        })
        .slice(0, 6)
    : [];

  function detect(text: string, caret: number) {
    const before = text.slice(0, caret);
    const m = before.match(/(^|\s)@([^\s@]{0,30})$/);
    if (m) {
      setQuery({ start: caret - m[2].length - 1, text: m[2] });
      setIndex(0);
    } else setQuery(null);
  }

  function pick(i: number) {
    const m = matches[i];
    if (!m || !query) return;
    const name = memberName(m);
    const caret = ref.current?.selectionStart ?? value.length;
    const next = `${value.slice(0, query.start)}@${name} ${value.slice(caret)}`;
    onChange(next);
    onPick([...picked.filter((p) => p.userId !== m.user_id), { name, userId: m.user_id }]);
    setQuery(null);
    const pos = query.start + name.length + 2;
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        rows={rows}
        value={value}
        autoFocus={autoFocus}
        maxLength={10000}
        placeholder={placeholder}
        onFocus={onFocus}
        onChange={(e) => {
          onChange(e.target.value);
          detect(e.target.value, e.target.selectionStart);
        }}
        onClick={(e) => detect(value, e.currentTarget.selectionStart)}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
        onKeyDown={(e) => {
          if (query && matches.length) {
            if (e.key === "ArrowDown") return e.preventDefault(), setIndex((i) => (i + 1) % matches.length);
            if (e.key === "ArrowUp") return e.preventDefault(), setIndex((i) => (i - 1 + matches.length) % matches.length);
            if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), pick(index);
          }
          if (e.key === "Escape") {
            e.stopPropagation();
            if (query) return setQuery(null);
            onCancel?.();
          }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) onSubmit?.();
        }}
        className="input resize-none shadow-sm"
      />
      {query && matches.length ? (
        <ul
          role="listbox"
          className="absolute left-0 top-full z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-800"
        >
          {matches.map((m, i) => (
            <li key={m.user_id}>
              <button
                type="button"
                role="option"
                aria-selected={i === index}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm ${
                  i === index ? "bg-trello/10" : "hover:bg-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                <Avatar name={memberName(m)} url={m.profile?.avatar_url} size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{memberName(m)}</span>
                  <span className="block truncate text-xs text-slate-500">{m.profile?.email}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Renders a stored comment body, highlighting @mentions. */
export function CommentBody({ body, me }: { body: string; me: string }) {
  return (
    <>
      {parseBody(body).map((p, i) =>
        p.kind === "text" ? (
          <span key={i}>{p.text}</span>
        ) : (
          <span
            key={i}
            className={`rounded px-1 font-medium ${
              p.userId === me ? "bg-trello text-white" : "bg-trello/15 text-trello dark:text-sky-300"
            }`}
          >
            @{p.name}
          </span>
        ),
      )}
    </>
  );
}
