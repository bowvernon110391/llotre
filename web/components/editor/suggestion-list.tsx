"use client";

import { forwardRef, useImperativeHandle, useState } from "react";
import { ReactRenderer } from "@tiptap/react";
import type { SuggestionKeyDownProps, SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";

export type ListHandle = { onKeyDown: (e: KeyboardEvent) => boolean };

type ListProps<I> = {
  items: I[];
  command: (item: I) => void;
  renderItem: (item: I, active: boolean) => React.ReactNode;
  itemKey: (item: I) => string;
  empty?: string;
};

function ListInner<I>({ items, command, renderItem, itemKey, empty }: ListProps<I>, ref: React.Ref<ListHandle>) {
  const [index, setIndex] = useState(0);
  // reset highlight when the list changes — derived-state pattern
  const [seen, setSeen] = useState(items);
  if (seen !== items) {
    setSeen(items);
    setIndex(0);
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => {
      if (!items.length) return false;
      if (e.key === "ArrowDown") return setIndex((i) => (i + 1) % items.length), true;
      if (e.key === "ArrowUp") return setIndex((i) => (i - 1 + items.length) % items.length), true;
      if (e.key === "Enter" || e.key === "Tab") {
        const it = items[index];
        if (it) command(it);
        return true;
      }
      return false;
    },
  }));

  if (!items.length) {
    return empty ? (
      <div className="suggestion-pop px-3 py-2 text-sm text-slate-500">{empty}</div>
    ) : null;
  }
  return (
    <ul role="listbox" className="suggestion-pop max-h-72 overflow-y-auto p-1">
      {items.map((it, i) => (
        <li key={itemKey(it)}>
          <button
            type="button"
            role="option"
            aria-selected={i === index}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setIndex(i)}
            onClick={() => command(it)}
            className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm ${
              i === index ? "bg-trello/10" : "hover:bg-slate-100 dark:hover:bg-slate-700"
            }`}
          >
            {renderItem(it, i === index)}
          </button>
        </li>
      ))}
    </ul>
  );
}

const SuggestionList = forwardRef(ListInner) as <I>(p: ListProps<I> & { ref?: React.Ref<ListHandle> }) => React.ReactElement | null;

/** Suggestion `render` that shows a SuggestionList anchored at the caret. */
export function listRenderer<I>(
  view: Pick<ListProps<I>, "renderItem" | "itemKey" | "empty">,
  /** set while the popup is open (editor Esc/Ctrl+Enter must not fire then) */
  open?: { current: boolean },
): NonNullable<SuggestionOptions<I, I>["render"]> {
  return () => {
    let comp: ReactRenderer<ListHandle, ListProps<I>> | null = null;
    let unmount: (() => void) | null = null;
    const toProps = (p: SuggestionProps<I, I>): ListProps<I> => ({ ...view, items: p.items, command: p.command });
    return {
      onStart: (p) => {
        comp = new ReactRenderer(SuggestionList as never, { props: toProps(p), editor: p.editor });
        comp.element.style.zIndex = "60";
        unmount = p.mount(comp.element);
        if (open) open.current = true;
      },
      onUpdate: (p) => comp?.updateProps(toProps(p)),
      onKeyDown: (p: SuggestionKeyDownProps) => {
        if (p.event.key === "Escape") return false;
        return comp?.ref?.onKeyDown(p.event) ?? false;
      },
      onExit: () => {
        if (open) open.current = false;
        unmount?.();
        comp?.destroy();
        comp = null;
        unmount = null;
      },
    };
  };
}
