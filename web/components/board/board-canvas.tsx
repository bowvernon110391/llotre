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
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { boardState, sortedCardsOf, sortedLists, useBoard, useSortedLists } from "@/lib/store/board-store";
import { keyAtIndex, keyBetween } from "@/lib/positions";
import { persistCardMove, persistListMove } from "@/lib/mutations/board";
import type { Card, List } from "@/lib/types";
import { markDragEnd } from "@/lib/card-url";
import { beginWrite, endWrite } from "@/lib/pending";
import { ListColumn, ListPreview } from "./list-column";
import { CardPreview } from "./card-tile";
import { AddListComposer } from "./add-list";

export const listDndId = (id: string) => `list:${id}`;
export const cardDndId = (id: string) => `card:${id}`;
const parse = (dndId: string | number) => {
  const [type, id] = String(dndId).split(":");
  return { type: type as "list" | "card", id };
};

type Active = { type: "card"; card: Card } | { type: "list"; list: List } | null;

export function BoardCanvas() {
  const lists = useSortedLists();
  const dndId = useId(); // stable across SSR/hydration (dnd-kit aria ids)
  const [active, setActive] = useState<Active>(null);
  const original = useRef<Card | List | null>(null);
  const dragKey = useRef<string | null>(null);
  const readOnly = useBoard((s) => s.readOnly);

  // animated backgrounds pause during a drag
  const setDragging = useBoard((s) => s.setDragging);
  const dragging = active !== null;
  useEffect(() => {
    setDragging(dragging);
    return () => setDragging(false);
  }, [dragging, setDragging]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Enter opens a card, so only Space picks it up.
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  const collision: CollisionDetection = (args) => {
    const activeType = parse(args.active.id).type;
    if (activeType === "list") {
      return closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) => parse(c.id).type === "list"),
      });
    }
    const hits = pointerWithin(args);
    const pool = hits.length ? hits : rectIntersection(args);
    const cardHit = pool.find((h) => parse(h.id).type === "card");
    if (cardHit) return [cardHit];
    const listHit = pool.find((h) => parse(h.id).type === "list");
    if (!listHit) return [];
    // Over a list but not a card: snap to the closest card in that list (if any).
    const listId = parse(listHit.id).id;
    const cards = args.droppableContainers.filter((c) => {
      const p = parse(c.id);
      return p.type === "card" && p.id !== parse(args.active.id).id && boardState().cards[p.id]?.list_id === listId;
    });
    return cards.length ? closestCenter({ ...args, droppableContainers: cards }) : [listHit];
  };

  function onDragStart({ active: a }: DragStartEvent) {
    const { type, id } = parse(a.id);
    const s = boardState();
    // hold realtime echoes for the dragged row until the drop is persisted
    dragKey.current = `${type === "card" ? "cards" : "lists"}:${id}`;
    beginWrite([dragKey.current]);
    if (type === "card" && s.cards[id]) {
      original.current = s.cards[id];
      setActive({ type: "card", card: s.cards[id] });
    } else if (type === "list" && s.lists[id]) {
      original.current = s.lists[id];
      setActive({ type: "list", list: s.lists[id] });
    }
  }

  /** Moving a card into another list happens live, so the target list makes room. */
  function onDragOver({ active: a, over }: DragOverEvent) {
    if (!over) return;
    const act = parse(a.id);
    if (act.type !== "card") return;
    const s = boardState();
    const card = s.cards[act.id];
    if (!card) return;
    const ov = parse(over.id);
    const targetList = ov.type === "card" ? s.cards[ov.id]?.list_id : ov.id;
    if (!targetList || targetList === card.list_id) return;

    const target = sortedCardsOf(targetList, card.id);
    let index = target.length;
    if (ov.type === "card") {
      const overIndex = target.findIndex((c) => c.id === ov.id);
      const activeRect = a.rect.current.translated;
      const below = activeRect ? activeRect.top + activeRect.height / 2 > over.rect.top + over.rect.height / 2 : false;
      index = overIndex < 0 ? target.length : overIndex + (below ? 1 : 0);
    }
    s.applyPatch({
      table: "cards",
      operation: "UPDATE",
      record: { id: card.id, list_id: targetList, position: keyAtIndex(target, index) },
    });
  }

  function onDragEnd({ active: a, over }: DragEndEvent) {
    const act = parse(a.id);
    const orig = original.current;
    markDragEnd();
    setActive(null);
    original.current = null;
    releaseDrag();
    if (!orig) return;
    const s = boardState();

    if (!over) {
      s.applyPatch({ table: act.type === "card" ? "cards" : "lists", operation: "UPDATE", record: orig });
      return;
    }
    const ov = parse(over.id);

    if (act.type === "card") {
      const card = s.cards[act.id];
      if (ov.type === "card" && ov.id !== act.id && s.cards[ov.id]?.list_id === card.list_id) {
        const cards = sortedCardsOf(card.list_id);
        const from = cards.findIndex((c) => c.id === act.id);
        const to = cards.findIndex((c) => c.id === ov.id);
        if (from !== to) {
          const moved = arrayMove(cards, from, to);
          s.applyPatch({
            table: "cards",
            operation: "UPDATE",
            record: { id: act.id, position: keyBetween(moved[to - 1]?.position, moved[to + 1]?.position) },
          });
        }
      }
      void persistCardMove(act.id, orig as Card);
      return;
    }

    if (ov.type === "list" && ov.id !== act.id) {
      const all = sortedLists();
      const from = all.findIndex((l) => l.id === act.id);
      const to = all.findIndex((l) => l.id === ov.id);
      const moved = arrayMove(all, from, to);
      s.applyPatch({
        table: "lists",
        operation: "UPDATE",
        record: { id: act.id, position: keyBetween(moved[to - 1]?.position, moved[to + 1]?.position) },
      });
      void persistListMove(act.id, orig as List);
    }
  }

  function releaseDrag() {
    // persist*() runs its own beginWrite synchronously before this release takes effect
    const k = dragKey.current;
    dragKey.current = null;
    if (k) queueMicrotask(() => endWrite([k]));
  }

  function onDragCancel() {
    markDragEnd();
    releaseDrag();
    const orig = original.current;
    if (orig) {
      boardState().applyPatch({ table: "list_id" in orig ? "cards" : "lists", operation: "UPDATE", record: orig });
    }
    original.current = null;
    setActive(null);
  }

  return (
    <DndContext
      id={dndId}
      sensors={readOnly ? [] : sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <div className="flex flex-1 snap-x snap-mandatory items-start gap-3 overflow-x-auto overflow-y-hidden p-3 sm:snap-none">
        <SortableContext items={lists.map((l) => listDndId(l.id))} strategy={horizontalListSortingStrategy}>
          {lists.map((l) => (
            <ListColumn key={l.id} list={l} />
          ))}
        </SortableContext>
        {readOnly ? null : <AddListComposer />}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
        {active?.type === "card" ? <CardPreview card={active.card} /> : null}
        {active?.type === "list" ? <ListPreview list={active.list} /> : null}
      </DragOverlay>
    </DndContext>
  );
}
