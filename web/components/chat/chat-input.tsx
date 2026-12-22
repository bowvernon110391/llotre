"use client";

import { useLayoutEffect, useRef } from "react";
import { useMentionPicker, type Person } from "@/components/mention-picker";

export const touchKeyboard = () => window.matchMedia("(pointer: coarse)").matches;

/** Growing plain textarea with @mentions. Enter sends (Shift+Enter = new line); on touch Enter is a new line. */
export function ChatInput({
  value,
  people,
  placeholder,
  autoFocus,
  onChange,
  onPick,
  onSubmit,
  onCancel,
  onFiles,
}: {
  value: string;
  people: Person[];
  placeholder: string;
  autoFocus?: boolean;
  onChange: (text: string) => void;
  onPick: (person: { name: string; userId: string }) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onFiles?: (files: File[]) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const mention = useMentionPicker({
    people,
    placement: "top",
    onPick: (text, caret, person) => {
      onPick(person);
      onChange(text);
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
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !autoFocus || touchKeyboard()) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);

  return (
    <div className="relative min-w-0 flex-1">
      <textarea
        ref={ref}
        rows={1}
        value={value}
        maxLength={4000}
        placeholder={placeholder}
        aria-label={placeholder}
        // 16px on phones: iOS zooms the page into smaller inputs
        className="input block max-h-36 resize-none overflow-y-auto max-sm:text-base"
        onChange={(e) => {
          onChange(e.target.value);
          mention.track(e.target);
        }}
        onSelect={(e) => mention.track(e.currentTarget)}
        onBlur={mention.close}
        onPaste={(e) => {
          const files = [...e.clipboardData.files];
          if (!files.length || !onFiles) return;
          e.preventDefault();
          onFiles(files);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || mention.onKeyDown(e)) return;
          if (e.key === "Enter" && !e.shiftKey && !touchKeyboard()) {
            e.preventDefault();
            onSubmit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      {mention.popup}
    </div>
  );
}
