"use client";

import { updateCard } from "@/lib/mutations/board";
import { stopDrag } from "@/lib/stop-drag";

/**
 * Trello-style round "mark complete" checkbox.
 * `reveal` = only show on hover/focus while incomplete (card tiles); always shown when complete.
 */
export function CompleteToggle({
  cardId,
  completed,
  size = 16,
  reveal = false,
  interactive = true,
}: {
  cardId: string;
  completed: boolean;
  size?: number;
  reveal?: boolean;
  interactive?: boolean;
}) {
  const hidden = reveal && !completed;
  const cls = `inline-flex shrink-0 items-center justify-center rounded-full border-2 transition-all ${
    completed
      ? "border-green-600 bg-green-600 text-white"
      : "border-slate-400 bg-white text-transparent hover:border-green-600 hover:text-green-600 dark:border-slate-500 dark:bg-slate-800"
  }`;
  const icon = (
    <svg viewBox="0 0 24 24" width={size - 6} height={size - 6} fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );

  if (!interactive) {
    return hidden ? null : (
      <span className={cls} style={{ width: size, height: size }}>
        {icon}
      </span>
    );
  }

  const button = (
    <button
      type="button"
      role="checkbox"
      aria-checked={completed}
      aria-label={completed ? "Mark incomplete" : "Mark complete"}
      title={completed ? "Mark incomplete" : "Mark complete"}
      {...stopDrag}
      onClick={(e) => {
        e.stopPropagation();
        void updateCard(cardId, { completed: !completed });
      }}
      style={{ width: size, height: size }}
      className={cls}
    >
      {icon}
    </button>
  );

  // Hover-reveal: slide the checkbox in from zero width (like Trello) so the title shifts right.
  return hidden ? (
    <span className="inline-flex max-w-0 overflow-hidden opacity-0 transition-all duration-150 group-hover:max-w-6 group-hover:opacity-100 focus-within:max-w-6 focus-within:opacity-100">
      {button}
    </span>
  ) : (
    button
  );
}
