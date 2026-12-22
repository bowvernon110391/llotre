"use client";

import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { formatDistanceToNow } from "date-fns";
import { useBoard, useLabels, useMembers, memberName, isFilterActive, mergeActivities, EMPTY_FILTER, type DueFilter } from "@/lib/store/board-store";
import { deleteCard, deleteList, updateCard, updateList } from "@/lib/mutations/board";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { describeActivity } from "@/lib/activity";
import { openCard } from "@/lib/card-url";
import type { Activity } from "@/lib/types";
import { headerPopover, Popover } from "@/components/popover";
import { Avatar } from "@/components/avatar";
import { ActivityIcon, ArchiveIcon, FilterIcon, MotionIcon, XIcon } from "@/components/icons";
import { useMotionSwitch } from "./use-motion";

const barBtn = "flex items-center gap-1.5 rounded px-2 py-1.5 text-sm font-medium hover:bg-white/20";

/** Only on boards with an animated background. */
export function MotionButton() {
  const { available, on, reduced, label, toggle } = useMotionSwitch();
  if (!available) return null;
  return (
    <button aria-label={label} title={label} disabled={reduced} onClick={toggle} className={`${barBtn} disabled:opacity-50`}>
      <MotionIcon playing={on} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Filter
// ---------------------------------------------------------------------------
const DUE_OPTIONS: { key: DueFilter; label: string }[] = [
  { key: "overdue", label: "Overdue" },
  { key: "soon", label: "Due in the next day" },
  { key: "none", label: "No due date" },
  { key: "complete", label: "Marked complete" },
];

export function FilterButton() {
  const [open, setOpen] = useState(false);
  const filter = useBoard((s) => s.filter);
  const setFilter = useBoard((s) => s.setFilter);
  const labels = useLabels();
  const members = useMembers();
  const activeCount = filter.labels.length + filter.members.length + filter.due.length + (filter.text.trim() ? 1 : 0);

  const toggleIn = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <div className="md:relative">
      <div className="relative">
        <button aria-label="Filter" title="Filter cards" className={`${barBtn} ${isFilterActive(filter) ? "bg-white/30" : ""}`} onClick={() => setOpen((o) => !o)}>
          <FilterIcon />
          <span className="hidden sm:inline">Filter</span>
          {activeCount ? <span className="rounded-full bg-white px-1.5 text-xs text-trello">{activeCount}</span> : null}
        </button>
        {isFilterActive(filter) ? (
          <button aria-label="Clear filters" className="absolute -right-1 -top-1 rounded-full bg-white p-0.5 text-slate-700 shadow" onClick={() => setFilter(EMPTY_FILTER)}>
            <XIcon className="h-3 w-3" />
          </button>
        ) : null}
      </div>
      <Popover open={open} onClose={() => setOpen(false)} align="right" className={`w-80 max-h-[70vh] overflow-y-auto ${headerPopover}`}>
        <div className="mb-2 text-center text-xs font-semibold text-slate-500">Filter cards</div>
        <input
          autoFocus
          className="input mb-3"
          placeholder="Search titles and descriptions…"
          value={filter.text}
          onChange={(e) => setFilter({ text: e.target.value })}
        />
        <div className="mb-1 text-xs font-semibold text-slate-500">Members</div>
        <div className="mb-3 space-y-0.5">
          {members.map((m) => (
            <label key={m.user_id} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-700">
              <input type="checkbox" checked={filter.members.includes(m.user_id)} onChange={() => setFilter({ members: toggleIn(filter.members, m.user_id) })} />
              <Avatar name={memberName(m)} url={m.profile?.avatar_url} size={20} />
              <span className="truncate">{memberName(m)}</span>
            </label>
          ))}
        </div>
        <div className="mb-1 text-xs font-semibold text-slate-500">Due date</div>
        <div className="mb-3 space-y-0.5">
          {DUE_OPTIONS.map((o) => (
            <label key={o.key} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-700">
              <input type="checkbox" checked={filter.due.includes(o.key)} onChange={() => setFilter({ due: toggleIn(filter.due, o.key) })} />
              {o.label}
            </label>
          ))}
        </div>
        {labels.length ? (
          <>
            <div className="mb-1 text-xs font-semibold text-slate-500">Labels</div>
            <div className="space-y-0.5">
              {labels.map((l) => (
                <label key={l.id} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-700">
                  <input type="checkbox" checked={filter.labels.includes(l.id)} onChange={() => setFilter({ labels: toggleIn(filter.labels, l.id) })} />
                  <span className="h-6 flex-1 truncate rounded px-2 leading-6 text-slate-900" style={{ background: l.color }}>
                    {l.name}
                  </span>
                </label>
              ))}
            </div>
          </>
        ) : null}
        {isFilterActive(filter) ? (
          <button className="btn-subtle mt-3 w-full bg-slate-100 dark:bg-slate-700" onClick={() => setFilter(EMPTY_FILTER)}>
            Clear filters
          </button>
        ) : null}
      </Popover>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Board activity feed
// ---------------------------------------------------------------------------
/** Latest board activity (null = loading); fetched while `open`, then kept live. */
export function useBoardActivities(open: boolean) {
  const boardId = useBoard((s) => s.board.id);
  const [loaded, setItems] = useState<Activity[] | null>(null);
  const live = useBoard((s) => s.liveActivities);
  const items = loaded === null ? null : mergeActivities(live, loaded).slice(0, 50);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getSupabaseBrowser()
      .from("activities")
      .select("*")
      .eq("board_id", boardId)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data }: { data: unknown }) => !cancelled && setItems((data ?? []) as Activity[]));
    return () => {
      cancelled = true;
    };
  }, [open, boardId]);

  return items;
}

export function ActivityFeed({ items, onOpenCard }: { items: Activity[] | null; onOpenCard: () => void }) {
  const lists = useBoard((s) => s.lists);
  const members = useBoard((s) => s.members);

  if (items === null) return <div className="p-4 text-center text-sm text-slate-500">Loading…</div>;
  if (items.length === 0) return <div className="p-4 text-center text-sm text-slate-500">No activity yet.</div>;
  return (
    <ul className="space-y-3">
      {items.map((a) => {
        const m = a.actor_id ? members[a.actor_id] : undefined;
        return (
          <li key={a.id} className="flex gap-2 text-sm">
            <Avatar name={memberName(m)} url={m?.profile?.avatar_url} size={28} />
            <div className="min-w-0">
              <span className="font-semibold">{memberName(m)}</span>{" "}
              {a.card_id ? (
                <button
                  className="text-left hover:underline"
                  onClick={() => {
                    onOpenCard();
                    openCard(a.card_id!);
                  }}
                >
                  {describeActivity(a, lists, members, true)}
                </button>
              ) : (
                <span>{describeActivity(a, lists, members, true)}</span>
              )}
              <div className="text-xs text-slate-500">{formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ActivityButton() {
  const [open, setOpen] = useState(false);
  const items = useBoardActivities(open);

  return (
    <div className="relative">
      <button aria-label="Activity" title="Board activity" className={barBtn} onClick={() => setOpen((o) => !o)}>
        <ActivityIcon />
        <span className="hidden lg:inline">Activity</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align="right" className="w-96 max-w-[90vw] max-h-[70vh] overflow-y-auto">
        <div className="mb-2 text-center text-xs font-semibold text-slate-500">Activity</div>
        <ActivityFeed items={items} onOpenCard={() => setOpen(false)} />
      </Popover>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Archived items
// ---------------------------------------------------------------------------
export function ArchivePanel({ onOpenCard }: { onOpenCard?: () => void }) {
  const [tab, setTab] = useState<"cards" | "lists">("cards");
  const cards = useBoard(useShallow((s) => Object.values(s.cards).filter((c) => c.archived_at)));
  const lists = useBoard(useShallow((s) => Object.values(s.lists).filter((l) => l.archived_at)));
  const allLists = useBoard((s) => s.lists);

  return (
    <>
      <div className="mb-3 flex gap-1">
        {(["cards", "lists"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded px-2 py-1 text-sm ${tab === t ? "bg-trello text-white" : "bg-slate-100 dark:bg-slate-700"}`}
          >
            {t === "cards" ? `Cards (${cards.length})` : `Lists (${lists.length})`}
          </button>
        ))}
      </div>
      {tab === "cards" ? (
        cards.length ? (
          <ul className="space-y-2">
            {cards.map((c) => (
              <li key={c.id} className="rounded bg-slate-50 p-2 text-sm dark:bg-slate-900">
                <button
                  className="block w-full truncate text-left font-medium hover:underline"
                  onClick={() => {
                    onOpenCard?.();
                    openCard(c.id);
                  }}
                >
                  {c.title}
                </button>
                <div className="text-xs text-slate-500">in {allLists[c.list_id]?.title ?? "?"}</div>
                <div className="mt-1 flex gap-3 text-xs">
                  <button className="underline" onClick={() => updateCard(c.id, { archived_at: null })}>Send to board</button>
                  <button className="text-red-600 underline" onClick={() => confirm("Delete this card permanently?") && deleteCard(c.id)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-4 text-center text-sm text-slate-500">No archived cards.</div>
        )
      ) : lists.length ? (
        <ul className="space-y-2">
          {lists.map((l) => (
            <li key={l.id} className="flex items-center gap-2 rounded bg-slate-50 p-2 text-sm dark:bg-slate-900">
              <span className="flex-1 truncate font-medium">{l.title}</span>
              <button className="text-xs underline" onClick={() => updateList(l.id, { archived_at: null })}>Restore</button>
              <button className="text-xs text-red-600 underline" onClick={() => confirm(`Delete list "${l.title}" and its cards?`) && deleteList(l.id)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="p-4 text-center text-sm text-slate-500">No archived lists.</div>
      )}
    </>
  );
}

export function ArchiveButton() {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button aria-label="Archived" title="Archived items" className={barBtn} onClick={() => setOpen((o) => !o)}>
        <ArchiveIcon />
        <span className="hidden lg:inline">Archived</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align="right" className="w-80 max-h-[70vh] overflow-y-auto">
        <div className="mb-2 text-center text-xs font-semibold text-slate-500">Archived items</div>
        <ArchivePanel />
      </Popover>
    </div>
  );
}
