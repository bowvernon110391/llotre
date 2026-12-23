"use client";

import { useState } from "react";
import { useDndContext, useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useBoard, useChecklistItems } from "@/lib/store/board-store";
import { addChecklistItem, deleteChecklist, deleteChecklistItem, renameChecklist, updateChecklistItem } from "@/lib/mutations/card";
import type { Checklist, ChecklistItem } from "@/lib/types";
import { parseInline, inlineText } from "@/lib/inline-md";
import { InlineEdit } from "@/components/inline-edit";
import { InlineMarkdown } from "@/components/inline-markdown";
import { Popover } from "@/components/popover";
import { CheckSquareIcon, ClockIcon, GripIcon, UserIcon, XIcon } from "@/components/icons";
import { checklistDndId } from "./checklist-dnd";
import { ChecklistInput } from "./checklist-input";
import { ItemAssignees, ItemDuePicker, ItemMembersPicker, itemDueStyle } from "./checklist-item-meta";

const onControl = (e: React.SyntheticEvent) => !!(e.target as HTMLElement).closest("input, textarea, button");

function ChecklistItemRow({ item }: { item: ChecklistItem }) {
  const me = useBoard((s) => s.me);
  const readOnly = useBoard((s) => s.readOnly);
  const [editing, setEditing] = useState(false);
  const [pop, setPop] = useState<"assign" | "due" | null>(null);
  const due = itemDueStyle(item);
  const close = () => setPop(null);
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: { draggable: editing || readOnly },
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      // drag from anywhere on the row except its controls (touch: long press)
      onMouseDown={(e) => !onControl(e) && listeners?.onMouseDown?.(e)}
      onTouchStart={(e) => !onControl(e) && listeners?.onTouchStart?.(e)}
      className={`group relative flex items-start gap-2 rounded px-1 hover:bg-slate-100 dark:hover:bg-slate-800 ${
        editing || readOnly ? "" : "cursor-pointer pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      } ${isDragging ? "opacity-40" : ""}`}
    >
      {readOnly ? null : (
        // keyboard only: takes no space and shows just while it has keyboard focus
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          aria-label="Move item"
          onKeyDown={(e) => listeners?.onKeyDown?.(e)}
          className="pointer-events-none absolute -left-4 top-0 flex h-7 w-4 items-center justify-center rounded text-slate-400 opacity-0 focus-visible:opacity-100"
        >
          <GripIcon />
        </button>
      )}
      <input
        type="checkbox"
        checked={item.completed}
        onChange={(e) => updateChecklistItem(item.id, { completed: e.target.checked })}
        className="mt-1.5 h-4 w-4 shrink-0"
        aria-label={inlineText(parseInline(item.text))}
      />
      <div className="min-w-0 flex-1 py-0.5">
        {editing ? (
          <ChecklistInput
            value={item.text}
            saveOnBlur
            onSave={(t) => {
              setEditing(false);
              if (t !== item.text) void updateChecklistItem(item.id, { text: t });
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div
            role={readOnly ? undefined : "button"}
            tabIndex={readOnly ? undefined : 0}
            onClick={() => !readOnly && setEditing(true)}
            onKeyDown={(e) => e.key === "Enter" && !readOnly && setEditing(true)}
            className={`py-0.5 text-sm ${item.completed ? "text-slate-500 line-through" : ""}`}
          >
            <InlineMarkdown text={item.text} me={me} />
          </div>
        )}
      </div>
      {!editing ? (
        <div className="flex shrink-0 items-center gap-1 pt-0.5">
          {due ? (
            <div className="relative">
              <button
                onClick={() => !readOnly && setPop("due")}
                title={due.title}
                className={`rounded px-1.5 py-0.5 text-xs font-medium ${due.cls}`}
              >
                {due.label}
              </button>
              <Popover open={pop === "due"} onClose={close} align="right"><ItemDuePicker item={item} onDone={close} /></Popover>
            </div>
          ) : null}
          <div className="relative">
            <button onClick={() => !readOnly && setPop("assign")} aria-label="Assign item" className="flex">
              <ItemAssignees itemId={item.id} />
            </button>
            <Popover open={pop === "assign"} onClose={close} align="right"><ItemMembersPicker itemId={item.id} /></Popover>
          </div>
          {readOnly ? null : (
            // focus-visible, not focus-within: a mouse drag leaves the row focused
            <span className={`flex group-hover:opacity-100 group-has-focus-visible:opacity-100 ${pop ? "" : "opacity-0"}`}>
              <button aria-label="Assign members" title="Assign" onClick={() => setPop("assign")} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                <UserIcon className="h-3.5 w-3.5" />
              </button>
              {!due ? (
                <span className="relative">
                  <button aria-label="Set due date" title="Due date" onClick={() => setPop("due")} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                    <ClockIcon className="h-3.5 w-3.5" />
                  </button>
                  <Popover open={pop === "due"} onClose={close} align="right"><ItemDuePicker item={item} onDone={close} /></Popover>
                </span>
              ) : null}
              <button aria-label="Delete item" onClick={() => deleteChecklistItem(item.id)} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                <XIcon className="h-3.5 w-3.5" />
              </button>
            </span>
          )}
        </div>
      ) : null}
    </li>
  );
}

export function ChecklistBlock({ checklist }: { checklist: Checklist }) {
  const items = useChecklistItems(checklist.id);
  const [hideDone, setHideDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const readOnly = useBoard((s) => s.readOnly);

  const done = items.filter((i) => i.completed).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  // a checked item being dragged in stays visible until it is dropped
  const activeId = useDndContext().active?.id;
  const shown = hideDone ? items.filter((i) => !i.completed || i.id === activeId) : items;
  const { setNodeRef } = useDroppable({ id: checklistDndId(checklist.id), data: { empty: shown.length === 0 } });

  return (
    <section ref={setNodeRef} className="mb-6">
      <div className="mb-2 flex items-center gap-2">
        <CheckSquareIcon className="h-5 w-5 text-slate-500" />
        <InlineEdit
          value={checklist.title}
          onSave={(t) => renameChecklist(checklist.id, t)}
          ariaLabel="Checklist title"
          className="min-w-0 flex-1 rounded px-1 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          inputClassName="input flex-1 font-semibold"
        />
        {done ? (
          <button className="btn-subtle bg-slate-100 text-xs dark:bg-slate-800" onClick={() => setHideDone((h) => !h)}>
            {hideDone ? `Show checked items (${done})` : "Hide checked items"}
          </button>
        ) : null}
        <button
          className="btn-subtle bg-slate-100 text-xs dark:bg-slate-800"
          onClick={() => confirm(`Delete checklist "${checklist.title}"?`) && deleteChecklist(checklist.id)}
        >
          Delete
        </button>
      </div>
      <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
        <span className="w-8 text-right">{pct}%</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div className={`h-full transition-all ${pct === 100 ? "bg-green-600" : "bg-trello"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <SortableContext items={shown.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <ul className="space-y-0.5">
          {shown.map((i) => (
            <ChecklistItemRow key={i.id} item={i} />
          ))}
        </ul>
      </SortableContext>
      {readOnly ? null : adding ? (
        <div className="mt-2 pl-7">
          <ChecklistInput
            value=""
            clearOnSave
            submitLabel="Add"
            placeholder="Add an item"
            onSave={(t) => void addChecklistItem(checklist.id, t)}
            onCancel={() => setAdding(false)}
          />
          <div className="mt-1 flex gap-1">
            <button className="btn-subtle" onClick={() => setAdding(false)}>Close</button>
          </div>
        </div>
      ) : (
        <button className="btn-subtle ml-7 mt-2 bg-slate-100 dark:bg-slate-800" onClick={() => setAdding(true)}>
          Add an item
        </button>
      )}
    </section>
  );
}
