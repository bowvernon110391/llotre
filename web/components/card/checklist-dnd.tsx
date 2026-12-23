"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  type Over,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { useBoard, useBoardApi } from "@/lib/store/board-store";
import { persistChecklistItemMove } from "@/lib/mutations/card";
import { byPosition, keyAmongVisible } from "@/lib/positions";
import { beginWrite, endWrite } from "@/lib/pending";
import type { ChecklistItem } from "@/lib/types";
import { InlineMarkdown } from "@/components/inline-markdown";

// Items use their plain id; the checklist around them is a drop target of its own.
const LIST = "checklist:";
export const checklistDndId = (id: string) => LIST + id;
const listIdOf = (dndId: string | number) => (String(dndId).startsWith(LIST) ? String(dndId).slice(LIST.length) : null);

/** Ids of the visible items in the checklist that `over` (an item) belongs to. */
const visibleIds = (over: Over): string[] => (over.data.current?.sortable?.items ?? []).map(String);

type Origin = Pick<ChecklistItem, "id" | "checklist_id" | "position">;

/** Up/Down jump to the next item, or to a checklist that shows no items. */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  if (event.code !== "ArrowUp" && event.code !== "ArrowDown") return;
  event.preventDefault();
  const { collisionRect, droppableContainers, droppableRects } = context;
  if (!collisionRect) return;
  const dir = event.code === "ArrowDown" ? 1 : -1;
  const x = collisionRect.left + collisionRect.width / 2;
  const y = collisionRect.top + collisionRect.height / 2;
  let best: { dx: number; dy: number } | null = null;
  for (const c of droppableContainers.getEnabled()) {
    if (listIdOf(c.id) && !c.data.current?.empty) continue;
    const r = droppableRects.get(c.id);
    if (!r) continue;
    const dy = r.top + r.height / 2 - y;
    if (dy * dir > 1 && (!best || Math.abs(dy) < Math.abs(best.dy))) best = { dx: r.left + r.width / 2 - x, dy };
  }
  return best ? { x: currentCoordinates.x + best.dx, y: currentCoordinates.y + best.dy } : undefined;
};

/** Drag and drop for the items of all checklists on one card. */
export function ChecklistDnd({ children }: { children: React.ReactNode }) {
  const api = useBoardApi();
  const dndId = useId();
  const readOnly = useBoard((s) => s.readOnly);
  const [activeId, setActiveId] = useState<string | null>(null);
  const origin = useRef<Origin | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // touch only starts on the handle, so no long press is needed
    useSensor(TouchSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: keyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  // Escape cancels the drag only: Modal ignores an Escape that is already defaultPrevented.
  useEffect(() => {
    if (!activeId) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && e.preventDefault();
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [activeId]);

  /** Put the dragged item back where it was. */
  function restore(o: Origin) {
    const s = api.getState();
    if (s.checklistItems[o.id]) s.applyPatch({ table: "checklist_items", operation: "UPDATE", record: o });
  }

  // Card closed mid-drag (e.g. browser back): undo the unsaved move and release the row.
  useEffect(
    () => () => {
      const o = origin.current;
      if (!o) return;
      origin.current = null;
      const s = api.getState();
      if (s.checklistItems[o.id]) s.applyPatch({ table: "checklist_items", operation: "UPDATE", record: o });
      s.setDragging(false);
      endWrite([`checklist_items:${o.id}`]);
    },
    [api],
  );

  const itemsOf = (listId: string, exceptId: string) =>
    Object.values(api.getState().checklistItems)
      .filter((i) => i.checklist_id === listId && i.id !== exceptId)
      .sort(byPosition);

  const collision: CollisionDetection = (args) => {
    const items = args.droppableContainers.filter((c) => !listIdOf(c.id));
    const lists = args.droppableContainers.filter((c) => listIdOf(c.id));
    if (!args.pointerCoordinates) {
      return closestCenter({ ...args, droppableContainers: [...items, ...lists.filter((c) => c.data.current?.empty)] });
    }
    // The checklist under the pointer, or the one the item is in while between/outside them.
    const byId = api.getState().checklistItems;
    const hit = pointerWithin({ ...args, droppableContainers: lists })[0];
    const listId = hit ? listIdOf(hit.id) : byId[String(args.active.id)]?.checklist_id;
    const inList = items.filter((c) => byId[String(c.id)]?.checklist_id === listId);
    return inList.length ? closestCenter({ ...args, droppableContainers: inList }) : hit ? [hit] : [];
  };

  function onDragStart({ active }: DragStartEvent) {
    const s = api.getState();
    const item = s.checklistItems[String(active.id)];
    if (!item) return;
    origin.current = { id: item.id, checklist_id: item.checklist_id, position: item.position };
    // hold realtime changes to the dragged row until the drop is persisted
    beginWrite([`checklist_items:${item.id}`]);
    s.setDragging(true); // pauses animated backgrounds
    setActiveId(item.id);
  }

  /** Entering another checklist moves the item there live, so that list makes room. */
  function onDragOver({ active, over }: DragOverEvent) {
    if (!over || !origin.current) return;
    const s = api.getState();
    const item = s.checklistItems[String(active.id)];
    if (!item) return;
    const target = listIdOf(over.id) ?? s.checklistItems[String(over.id)]?.checklist_id;
    if (!target || target === item.checklist_id) return;

    const visible = visibleIds(over).filter((id) => id !== item.id);
    const overIndex = visible.indexOf(String(over.id));
    const rect = active.rect.current.translated;
    const below = rect ? rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2 : false;
    const index = overIndex < 0 ? visible.length : overIndex + (below ? 1 : 0);
    s.applyPatch({
      table: "checklist_items",
      operation: "UPDATE",
      record: { id: item.id, checklist_id: target, position: keyAmongVisible(itemsOf(target, item.id), visible, index) },
    });
  }

  function finish(save: boolean, over: Over | null) {
    const o = origin.current;
    origin.current = null;
    setActiveId(null);
    if (!o) return;
    const s = api.getState();
    s.setDragging(false);
    const item = s.checklistItems[o.id];

    // no target, or the checklist was deleted by someone else meanwhile
    if (!save || !over || !item || !s.checklists[item.checklist_id]) {
      restore(o);
    } else {
      const visible = visibleIds(over);
      const from = visible.indexOf(o.id);
      const to = visible.indexOf(String(over.id));
      if (from >= 0 && to >= 0 && from !== to) {
        const others = arrayMove(visible, from, to).filter((id) => id !== o.id);
        s.applyPatch({
          table: "checklist_items",
          operation: "UPDATE",
          record: { id: o.id, position: keyAmongVisible(itemsOf(item.checklist_id, o.id), others, to) },
        });
      }
      void persistChecklistItemMove(o.id, o);
    }
    // after persist: its own beginWrite already ran, so the row never looks settled in between
    endWrite([`checklist_items:${o.id}`]);
  }

  return (
    <DndContext
      id={dndId}
      sensors={readOnly ? [] : sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={({ over }: DragEndEvent) => finish(true, over)}
      onDragCancel={() => finish(false, null)}
    >
      {children}
      <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
        {activeId ? <ItemPreview id={activeId} /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function ItemPreview({ id }: { id: string }) {
  const item = useBoard((s) => s.checklistItems[id]);
  const me = useBoard((s) => s.me);
  if (!item) return null;
  return (
    <div className="flex cursor-grabbing items-start gap-2 rounded bg-white px-1 shadow-lg ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
      <span className="w-4 shrink-0" />
      <input type="checkbox" checked={item.completed} readOnly tabIndex={-1} className="mt-1.5 h-4 w-4 shrink-0" />
      <div className={`min-w-0 flex-1 py-1 text-sm ${item.completed ? "text-slate-500 line-through" : ""}`}>
        <InlineMarkdown text={item.text} me={me} />
      </div>
    </div>
  );
}
