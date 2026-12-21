"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { memberName, useMembers } from "@/lib/store/board-store";
import { mentionsIn, plainBody, toMarkup } from "@/lib/mentions";
import { Avatar } from "@/components/avatar";

const QUERY_RE = /(^|\s)@([^\s@]{0,30})$/;

/**
 * Auto-growing one-line-ish textarea for checklist item text (raw inline markdown).
 * Enter saves, Esc cancels, newlines are dropped. `@` opens a board-member picker;
 * picked names are shown as "@Name" and saved as `@[Name](uuid)`.
 */
export function ChecklistInput({
  value,
  onSave,
  onCancel,
  placeholder,
  saveOnBlur = false,
  clearOnSave = false,
  submitLabel,
}: {
  submitLabel?: string;
  value: string;
  onSave: (markup: string) => void;
  onCancel: () => void;
  placeholder?: string;
  saveOnBlur?: boolean;
  clearOnSave?: boolean;
}) {
  const members = useMembers();
  const [text, setText] = useState(() => plainBody(value));
  const picked = useRef(mentionsIn(value));
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const done = useRef(false);

  const matches = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return members
      .filter((m) => memberName(m).toLowerCase().includes(q) || (m.profile?.email ?? "").toLowerCase().includes(q))
      .slice(0, 6);
  }, [members, query]);
  const open = query !== null && matches.length > 0;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  function updateQuery(el: HTMLTextAreaElement) {
    const m = QUERY_RE.exec(el.value.slice(0, el.selectionStart));
    setQuery(m ? m[2] : null);
    setIndex(0);
  }

  function pick(i: number) {
    const el = ref.current;
    const m = matches[i];
    if (!el || !m) return;
    const name = memberName(m).replace(/[[\]]/g, "");
    const caret = el.selectionStart;
    const before = text.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${name} `);
    const next = before + text.slice(caret);
    picked.current.push({ name, userId: m.user_id });
    setText(next);
    setQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length, before.length);
    });
  }

  function save() {
    const t = text.replace(/\s*\n\s*/g, " ").trim();
    if (!t) return onCancel();
    done.current = !clearOnSave;
    onSave(toMarkup(t, picked.current));
    if (clearOnSave) {
      setText("");
      picked.current = [];
    }
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        rows={1}
        value={text}
        maxLength={1000}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value.replace(/\n/g, ""));
          updateQuery(e.target);
        }}
        onSelect={(e) => updateQuery(e.currentTarget)}
        onBlur={() => {
          setQuery(null);
          if (saveOnBlur && !done.current) save();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (open) {
            if (e.key === "ArrowDown") return e.preventDefault(), setIndex((i) => (i + 1) % matches.length);
            if (e.key === "ArrowUp") return e.preventDefault(), setIndex((i) => (i - 1 + matches.length) % matches.length);
            if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), pick(index);
            if (e.key === "Escape") return e.preventDefault(), setQuery(null);
          }
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          } else if (e.key === "Escape") {
            e.preventDefault(); // keep the card modal open
            done.current = true;
            onCancel();
          }
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="input resize-none overflow-hidden text-sm"
      />
      {open ? (
        <ul role="listbox" className="suggestion-pop absolute left-0 top-full z-40 mt-1 w-64 p-1">
          {matches.map((m, i) => (
            <li key={m.user_id}>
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
                <Avatar name={memberName(m)} url={m.profile?.avatar_url} size={20} />
                <span className="truncate">{memberName(m)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-1 flex items-center gap-2">
        {submitLabel ? (
          <button type="button" className="btn-primary" onMouseDown={(e) => e.preventDefault()} onClick={save}>
            {submitLabel}
          </button>
        ) : null}
        <span className="text-[11px] text-slate-400">
          **bold** *italic* ~~strike~~ `code` [link](url) @mention · Enter to save
        </span>
      </div>
    </div>
  );
}
