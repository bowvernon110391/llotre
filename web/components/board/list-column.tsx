"use client";

import { useState } from "react";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useBoard, useListCards } from "@/lib/store/board-store";
import { deleteList, updateList } from "@/lib/mutations/board";
import type { List } from "@/lib/types";
import { stopDrag } from "@/lib/stop-drag";
import { InlineEdit } from "@/components/inline-edit";
import { Popover } from "@/components/popover";
import { DotsIcon } from "@/components/icons";
import { CardTile, CardPreview } from "./card-tile";
import { AddCardComposer } from "./add-card";

export function ListColumn({ list }: { list: List }) {
  const cards = useListCards(list.id);
  const [menu, setMenu] = useState(false);
  const [composerTop, setComposerTop] = useState(false);
  const readOnly = useBoard((s) => s.readOnly);
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: `list:${list.id}`,
  });

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex max-h-full w-[272px] shrink-0 snap-center flex-col rounded-xl bg-list text-slate-800 shadow-sm dark:bg-slate-900 dark:text-slate-100 ${
        isDragging ? "opacity-40" : ""
      }`}
    >
      <header
        {...attributes}
        {...listeners}
        className="relative flex cursor-grab items-center gap-1 px-2 pt-2 pb-1 active:cursor-grabbing"
      >
        {readOnly ? (
          <h3 className="min-w-0 flex-1 truncate px-2 py-1 text-sm font-semibold">{list.title}</h3>
        ) : (
          <InlineEdit
            value={list.title}
            ariaLabel="List title"
            onSave={(title) => updateList(list.id, { title })}
            className="min-w-0 flex-1 rounded px-2 py-1 text-sm font-semibold"
            inputClassName="input flex-1 font-semibold"
          />
        )}
        {readOnly ? null : <button
          aria-label="List actions"
          onClick={() => setMenu((m) => !m)}
          {...stopDrag}
          className="rounded p-1.5 hover:bg-slate-300/60 dark:hover:bg-slate-700"
        >
          <DotsIcon />
        </button>}
        <Popover open={menu} onClose={() => setMenu(false)} align="right">
          <div className="mb-1 px-3 py-1 text-center text-xs font-semibold text-slate-500">List actions</div>
          <button className="menu-item" onClick={() => { setMenu(false); setComposerTop(true); }}>
            Add card at top
          </button>
          <button className="menu-item" onClick={() => { setMenu(false); void updateList(list.id, { archived_at: new Date().toISOString() }); }}>
            Archive this list
          </button>
          <button
            className="menu-item text-red-600"
            onClick={() => {
              setMenu(false);
              if (confirm(`Delete list "${list.title}" and all its cards? This can't be undone.`)) void deleteList(list.id);
            }}
          >
            Delete list
          </button>
        </Popover>
      </header>

      {composerTop ? <AddCardComposer listId={list.id} atTop open onDone={() => setComposerTop(false)} /> : null}

      {/* pt/pb give the cards' hover ring (ring-2, drawn outside the box) room inside the scroll clip */}
      <div className="flex min-h-2 flex-col gap-2 overflow-y-auto px-2 pt-0.5 pb-1">
        <SortableContext items={cards.map((c) => `card:${c.id}`)} strategy={verticalListSortingStrategy}>
          {cards.map((c) => (
            <CardTile key={c.id} card={c} />
          ))}
        </SortableContext>
      </div>

      {!composerTop && !readOnly ? <AddCardComposer listId={list.id} /> : <div className="h-2" />}
    </section>
  );
}

/** Static copy shown in the DragOverlay while dragging a list. */
export function ListPreview({ list }: { list: List }) {
  const cards = useListCards(list.id);
  return (
    <section className="flex w-[272px] rotate-2 flex-col rounded-xl bg-list p-2 text-slate-800 shadow-2xl dark:bg-slate-900 dark:text-slate-100">
      <div className="px-2 py-1 text-sm font-semibold">{list.title}</div>
      <div className="flex flex-col gap-2">
        {cards.slice(0, 8).map((c) => (
          <CardPreview key={c.id} card={c} flat />
        ))}
      </div>
    </section>
  );
}
