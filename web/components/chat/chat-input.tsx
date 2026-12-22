"use client";

import { Suspense, lazy, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { useMentionPicker, type Person } from "@/components/mention-picker";

export const touchKeyboard = () => window.matchMedia("(pointer: coarse)").matches;

export type ChatInputProps = {
  value: string;
  /** People picked with @ in the plain box (it shows "@Name", see toMarkup). */
  picked: { name: string; userId: string }[];
  people: Person[];
  placeholder: string;
  autoFocus?: boolean;
  /** No border/background of its own (the composer draws the box). */
  bare?: boolean;
  onChange: (text: string) => void;
  onPick: (person: { name: string; userId: string }) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onFiles?: (files: File[]) => void;
  /** Receives a function that inserts text at the caret and focuses the box ("" = only focus). */
  insertRef?: React.Ref<(text: string) => void>;
};

export const boxClass = (bare?: boolean) => (bare ? "w-full bg-transparent px-2 py-1.5 text-sm outline-none" : "input");

// The editor is heavy: fetched when a chat is first opened. If that fails, the plain box stays.
const RichInput = lazy(() => import("./chat-rich-input").catch(() => ({ default: PlainInput })));

/** Message box: formats while typing on desktop; plain box on touch screens and until the editor has loaded. */
export function ChatInput(props: ChatInputProps) {
  const [touch] = useState(touchKeyboard);
  const focusedRef = useRef(!!props.autoFocus); // carried over when the editor replaces the plain box
  if (touch) return <PlainInput {...props} />;
  return (
    <Suspense fallback={<PlainInput {...props} focusedRef={focusedRef} />}>
      <RichInput {...props} focusedRef={focusedRef} />
    </Suspense>
  );
}

/** Growing plain textarea with @mentions. Enter sends (Shift+Enter = new line); on touch Enter is a new line. */
function PlainInput({
  value,
  people,
  placeholder,
  autoFocus,
  bare,
  onChange,
  onPick,
  onSubmit,
  onCancel,
  onFiles,
  insertRef,
  focusedRef,
}: ChatInputProps & { focusedRef?: React.RefObject<boolean> }) {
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

  useImperativeHandle(insertRef, () => (text: string) => {
    const el = ref.current;
    if (!el) return;
    const caret = el.selectionStart + text.length;
    if (text) onChange(value.slice(0, el.selectionStart) + text + value.slice(el.selectionEnd));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + (bare ? 0 : 2)}px`; // + borders
  }, [value, bare]);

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
        className={`${boxClass(bare)} block max-h-36 resize-none overflow-y-auto max-sm:text-base`}
        onChange={(e) => {
          onChange(e.target.value);
          mention.track(e.target);
        }}
        onSelect={(e) => mention.track(e.currentTarget)}
        onFocus={() => {
          if (focusedRef) focusedRef.current = true;
        }}
        onBlur={() => {
          if (focusedRef) focusedRef.current = false;
          mention.close();
        }}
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
