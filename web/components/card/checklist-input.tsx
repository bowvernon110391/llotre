"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { memberName, useMembers } from "@/lib/store/board-store";
import { mentionsIn, plainBody, toMarkup } from "@/lib/mentions";
import { useMentionPicker } from "@/components/mention-picker";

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
  const done = useRef(false);

  const people = useMemo(
    () =>
      members.map((m) => ({ id: m.user_id, name: memberName(m), email: m.profile?.email, avatar_url: m.profile?.avatar_url })),
    [members],
  );
  const mention = useMentionPicker({
    people,
    onPick: (next, caret, person) => {
      picked.current.push(person);
      setText(next);
      requestAnimationFrame(() => {
        ref.current?.focus();
        ref.current?.setSelectionRange(caret, caret);
      });
    },
  });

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
          mention.track(e.target);
        }}
        onSelect={(e) => mention.track(e.currentTarget)}
        onBlur={() => {
          mention.close();
          if (saveOnBlur && !done.current) save();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (mention.onKeyDown(e)) return;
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
      {mention.popup}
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
