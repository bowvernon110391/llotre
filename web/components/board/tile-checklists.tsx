"use client";

import { useSyncExternalStore } from "react";
import { useBoard, useChecklistItems, useChecklists } from "@/lib/store/board-store";
import { updateChecklistItem } from "@/lib/mutations/card";
import { stopDrag } from "@/lib/stop-drag";
import type { Checklist } from "@/lib/types";
import { InlineMarkdown } from "@/components/inline-markdown";
import { ItemAssignees, itemDueStyle } from "@/components/card/checklist-item-meta";

// ---------------------------------------------------------------------------
// Expanded/collapsed state per card, remembered in localStorage (per browser).
// ---------------------------------------------------------------------------
const KEY = "kangbang:expanded-checklists";
const listeners = new Set<() => void>();
let cache: Set<string> | null = null;

function read(): Set<string> {
  if (cache) return cache;
  try {
    cache = new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]);
  } catch {
    cache = new Set();
  }
  return cache;
}

export function toggleChecklistExpanded(cardId: string) {
  const next = new Set(read());
  if (next.has(cardId)) next.delete(cardId);
  else next.add(cardId);
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]));
  } catch {
    /* storage full / disabled: keep in memory */
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useChecklistExpanded(cardId: string) {
  return useSyncExternalStore(
    subscribe,
    () => read().has(cardId),
    () => false, // SSR: collapsed
  );
}

// ---------------------------------------------------------------------------
// Inline checklist items on the card tile (tick items without opening the card).
// ---------------------------------------------------------------------------
function TileChecklist({ checklist, showTitle }: { checklist: Checklist; showTitle: boolean }) {
  const items = useChecklistItems(checklist.id);
  const me = useBoard((s) => s.me);
  if (!items.length) return null;
  return (
    <div className="mt-1.5">
      {showTitle ? (
        <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{checklist.title}</div>
      ) : null}
      <ul className="space-y-0.5">
        {items.map((i) => (
          <li key={i.id}>
            <label
              {...stopDrag}
              onClick={(e) => e.stopPropagation()}
              className="flex cursor-pointer items-start gap-1.5 rounded px-1 py-0.5 text-[13px] hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <input
                type="checkbox"
                checked={i.completed}
                onChange={(e) => updateChecklistItem(i.id, { completed: e.target.checked })}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-green-600"
              />
              <span className={`min-w-0 flex-1 break-words ${i.completed ? "text-slate-400 line-through" : ""}`}>
                <InlineMarkdown text={i.text} me={me} />
              </span>
              <TileItemMeta item={i} />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TileItemMeta({ item }: { item: Parameters<typeof itemDueStyle>[0] & { id: string } }) {
  const due = itemDueStyle(item);
  return (
    <span className="flex shrink-0 items-center gap-1">
      {due ? (
        <span title={due.title} className={`rounded px-1 text-[11px] font-medium ${due.cls}`}>
          {due.label}
        </span>
      ) : null}
      <ItemAssignees itemId={item.id} size={18} />
    </span>
  );
}

export function TileChecklists({ cardId }: { cardId: string }) {
  const checklists = useChecklists(cardId);
  return (
    // mt-2: keep the divider clear of the badge row above (the checklist badge has its own background)
    <div className="mt-2 border-t border-slate-100 pt-0.5 dark:border-slate-700">
      {checklists.map((c) => (
        <TileChecklist key={c.id} checklist={c} showTitle={checklists.length > 1} />
      ))}
    </div>
  );
}

