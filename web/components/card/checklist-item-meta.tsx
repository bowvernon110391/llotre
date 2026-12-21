"use client";

import { useState } from "react";
import { differenceInHours, format, isPast } from "date-fns";
import { memberName, pairKey, useBoard, useItemMemberIds, useMembers } from "@/lib/store/board-store";
import { toggleItemMember, updateChecklistItem } from "@/lib/mutations/card";
import type { ChecklistItem } from "@/lib/types";
import { Avatar } from "@/components/avatar";

/** Due chip colour/label for a checklist item. */
export function itemDueStyle(item: Pick<ChecklistItem, "due_date" | "completed">) {
  if (!item.due_date) return null;
  const due = new Date(item.due_date);
  const cls = item.completed
    ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300"
    : isPast(due)
      ? "bg-red-600 text-white"
      : differenceInHours(due, new Date()) < 24
        ? "bg-amber-400 text-slate-900"
        : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200";
  return { cls, label: format(due, "d MMM"), title: format(due, "d MMM yyyy, HH:mm") };
}

export function ItemAssignees({ itemId, size = 22 }: { itemId: string; size?: number }) {
  const ids = useItemMemberIds(itemId);
  const members = useBoard((s) => s.members);
  if (!ids.length) return null;
  return (
    <span className="flex -space-x-1">
      {ids.slice(0, 3).map((id) => (
        <span key={id} title={memberName(members[id])}>
          <Avatar name={memberName(members[id])} url={members[id]?.profile?.avatar_url} size={size} />
        </span>
      ))}
      {ids.length > 3 ? <span className="pl-1.5 text-[11px] text-slate-500">+{ids.length - 3}</span> : null}
    </span>
  );
}

export function ItemMembersPicker({ itemId }: { itemId: string }) {
  const members = useMembers();
  const assigned = useBoard((s) => s.itemMembers);
  return (
    <div>
      <div className="mb-2 text-center text-xs font-semibold text-slate-500">Assign item</div>
      <ul className="space-y-0.5">
        {members.map((m) => {
          const on = !!assigned[pairKey(itemId, m.user_id)];
          return (
            <li key={m.user_id}>
              <button className="menu-item flex items-center gap-2" onClick={() => toggleItemMember(itemId, m.user_id)}>
                <Avatar name={memberName(m)} url={m.profile?.avatar_url} size={24} />
                <span className="flex-1 truncate">{memberName(m)}</span>
                {on ? <span className="text-trello">✓</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const toLocalInput = (iso: string | null) => (iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : "");

export function ItemDuePicker({ item, onDone }: { item: ChecklistItem; onDone: () => void }) {
  const [value, setValue] = useState(
    () => toLocalInput(item.due_date) || format(new Date(Date.now() + 86400000), "yyyy-MM-dd'T'12:00"),
  );
  return (
    <div>
      <div className="mb-2 text-center text-xs font-semibold text-slate-500">Item due date</div>
      <input type="datetime-local" className="input mb-3" value={value} onChange={(e) => setValue(e.target.value)} />
      <div className="flex gap-2">
        <button
          className="btn-primary"
          disabled={!value}
          onClick={() => {
            void updateChecklistItem(item.id, { due_date: new Date(value).toISOString() });
            onDone();
          }}
        >
          Save
        </button>
        {item.due_date ? (
          <button
            className="btn-subtle"
            onClick={() => {
              void updateChecklistItem(item.id, { due_date: null });
              onDone();
            }}
          >
            Remove
          </button>
        ) : null}
      </div>
    </div>
  );
}
