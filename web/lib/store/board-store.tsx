"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createStore, useStore, type StoreApi } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { differenceInHours, isPast } from "date-fns";
import type {
  Activity,
  Attachment,
  Board,
  BoardMember,
  BoardSnapshot,
  Card,
  CardLabel,
  CardMember,
  Checklist,
  ChecklistItem,
  ChecklistItemMember,
  Comment,
  Label,
  List,
  Patch,
} from "@/lib/types";
import { byPosition } from "@/lib/positions";

type Maps = {
  lists: Record<string, List>;
  cards: Record<string, Card>;
  labels: Record<string, Label>;
  cardLabels: Record<string, CardLabel>;
  members: Record<string, BoardMember>;
  cardMembers: Record<string, CardMember>;
  checklists: Record<string, Checklist>;
  checklistItems: Record<string, ChecklistItem>;
  itemMembers: Record<string, ChecklistItemMember>;
  comments: Record<string, Comment>;
  attachments: Record<string, Attachment>;
};

export type DueFilter = "overdue" | "soon" | "none" | "complete";
export type Filter = { text: string; labels: string[]; members: string[]; due: DueFilter[] };
export const EMPTY_FILTER: Filter = { text: "", labels: [], members: [], due: [] };

export type PresenceUser = { user_id: string; name: string; avatar_url: string | null; card_id: string | null };

export type BoardState = Maps & {
  board: Board;
  me: string;
  /** I starred this board. */
  starred: boolean;
  setStarred: (on: boolean) => void;
  /** My account setting: play animated backgrounds. */
  animate: boolean;
  setAnimate: (on: boolean) => void;
  /** A card or list is being dragged (animated background pauses). */
  dragging: boolean;
  setDragging: (on: boolean) => void;
  /** Admin viewing a board they are not a member of: no writes, no presence. */
  readOnly: boolean;
  deleted: boolean;
  removed: boolean;
  filter: Filter;
  presence: PresenceUser[];
  /** Activities that arrived live since the board was loaded (newest first, capped). */
  liveActivities: Activity[];
  setFilter: (f: Partial<Filter>) => void;
  setPresence: (p: PresenceUser[]) => void;
  replaceSnapshot: (s: BoardSnapshot) => void;
  markRemoved: () => void;
  /** Single entry point for local optimistic changes, server results and realtime events. */
  applyPatch: (p: Patch) => void;
};

export const pairKey = (a: string, b: string) => `${a}:${b}`;

/** Live activities (newest first) + a fetched page, de-duplicated by id, newest first. */
export function mergeActivities(live: Activity[], fetched: Activity[]): Activity[] {
  const seen = new Set<string>();
  const out: Activity[] = [];
  for (const a of [...live, ...fetched]) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out.sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
}

function indexBy<T>(rows: T[], key: (r: T) => string) {
  const out: Record<string, T> = {};
  for (const r of rows) out[key(r)] = r;
  return out;
}

type R = Record<string, unknown>;
const byId = (r: R) => r.id as string;

const TABLES: Record<string, { map: keyof Maps; key: (r: R) => string }> = {
  lists: { map: "lists", key: byId },
  cards: { map: "cards", key: byId },
  labels: { map: "labels", key: byId },
  card_labels: { map: "cardLabels", key: (r) => pairKey(r.card_id as string, r.label_id as string) },
  board_members: { map: "members", key: (r) => r.user_id as string },
  card_members: { map: "cardMembers", key: (r) => pairKey(r.card_id as string, r.user_id as string) },
  checklists: { map: "checklists", key: byId },
  checklist_items: { map: "checklistItems", key: byId },
  checklist_item_members: { map: "itemMembers", key: (r) => pairKey(r.item_id as string, r.user_id as string) },
  comments: { map: "comments", key: byId },
  attachments: { map: "attachments", key: byId },
};

/** Stable identity of a row in the store, e.g. "cards:<id>" (null for tables the store ignores). */
export function rowKey(table: string, record: R | null | undefined): string | null {
  const t = TABLES[table];
  return t && record ? `${table}:${t.key(record)}` : null;
}

function mapsFrom(s: BoardSnapshot): Maps {
  return {
    lists: indexBy(s.lists, (r) => r.id),
    cards: indexBy(s.cards, (r) => r.id),
    labels: indexBy(s.labels, (r) => r.id),
    cardLabels: indexBy(s.cardLabels, (r) => pairKey(r.card_id, r.label_id)),
    members: indexBy(s.members, (r) => r.user_id),
    cardMembers: indexBy(s.cardMembers, (r) => pairKey(r.card_id, r.user_id)),
    checklists: indexBy(s.checklists, (r) => r.id),
    checklistItems: indexBy(s.checklistItems, (r) => r.id),
    itemMembers: indexBy(s.itemMembers ?? [], (r) => pairKey(r.item_id, r.user_id)),
    comments: indexBy(s.comments, (r) => r.id),
    attachments: indexBy(s.attachments, (r) => r.id),
  };
}

function createBoardStore(s: BoardSnapshot, me: string, starred: boolean, animate: boolean) {
  return createStore<BoardState>()((set) => ({
    board: s.board,
    me,
    starred,
    setStarred: (on) => set({ starred: on }),
    animate,
    setAnimate: (on) => set({ animate: on }),
    dragging: false,
    setDragging: (on) => set({ dragging: on }),
    readOnly: !s.members.some((m) => m.user_id === me),
    deleted: false,
    removed: false,
    filter: EMPTY_FILTER,
    presence: [],
    liveActivities: [],
    ...mapsFrom(s),

    setFilter: (f) => set((st) => ({ filter: { ...st.filter, ...f } })),
    setPresence: (presence) => set({ presence }),
    replaceSnapshot: (snap) =>
      set((st) => ({
        board: snap.board,
        readOnly: !snap.members.some((m) => m.user_id === st.me),
        ...mapsFrom(snap),
      })),
    markRemoved: () => set({ removed: true }),

    applyPatch: ({ table, operation, record, old_record }) =>
      set((state) => {
        if (table === "boards") {
          if (operation === "DELETE") return { deleted: true };
          return record ? { board: { ...state.board, ...(record as Partial<Board>) } } : {};
        }
        if (table === "activities") {
          if (operation !== "INSERT" || !record) return {};
          return { liveActivities: [record as unknown as Activity, ...state.liveActivities].slice(0, 200) };
        }
        if (table === "profiles") {
          // a member renamed / changed avatar (rt_profiles_boards)
          const uid = record?.id as string | undefined;
          const m = uid ? state.members[uid] : undefined;
          if (!m) return {};
          return { members: { ...state.members, [uid!]: { ...m, profile: { ...m.profile, ...(record as object) } as BoardMember["profile"] } } };
        }
        const t = TABLES[table];
        if (!t) return {};
        const map = { ...(state[t.map] as R) };
        if (operation === "DELETE") {
          const row = old_record ?? record;
          if (!row) return {};
          delete map[t.key(row)];
        } else if (record) {
          const k = t.key(record);
          map[k] = { ...(map[k] as object | undefined), ...record };
        }
        return { [t.map]: map } as Partial<BoardState>;
      }),
  }));
}

// Per-request store via context (never a module global during SSR).
const Ctx = createContext<StoreApi<BoardState> | null>(null);

// Client-only pointer to the mounted board's store, for event-handler code (mutations).
let active: StoreApi<BoardState> | null = null;

export function BoardStoreProvider({
  snapshot,
  me,
  starred,
  animate,
  children,
}: {
  snapshot: BoardSnapshot;
  me: string;
  starred: boolean;
  animate: boolean;
  children: React.ReactNode;
}) {
  const [store] = useState(() => createBoardStore(snapshot, me, starred, animate));
  useEffect(() => {
    active = store;
    return () => {
      if (active === store) active = null;
    };
  }, [store]);
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useBoard<T>(selector: (s: BoardState) => T): T {
  const store = useContext(Ctx);
  if (!store) throw new Error("useBoard outside BoardStoreProvider");
  return useStore(store, selector);
}

/** The board store itself (for effects that outlive a render, e.g. realtime). */
export function useBoardApi(): StoreApi<BoardState> {
  const store = useContext(Ctx);
  if (!store) throw new Error("useBoardApi outside BoardStoreProvider");
  return store;
}

/** Current state of the mounted board (event handlers only). */
export function boardState(): BoardState {
  if (!active) throw new Error("no active board");
  return active.getState();
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------
export const isFilterActive = (f: Filter) =>
  !!f.text.trim() || f.labels.length > 0 || f.members.length > 0 || f.due.length > 0;

function matchesFilter(s: BoardState, c: Card): boolean {
  const f = s.filter;
  if (!isFilterActive(f)) return true;
  if (f.text.trim()) {
    const q = f.text.trim().toLowerCase();
    if (!c.title.toLowerCase().includes(q) && !(c.description ?? "").toLowerCase().includes(q)) return false;
  }
  if (f.labels.length && !f.labels.some((l) => s.cardLabels[pairKey(c.id, l)])) return false;
  if (
    f.members.length &&
    !f.members.some((m) => s.cardMembers[pairKey(c.id, m)]) &&
    // ...or someone in the filter has a checklist item on this card
    !Object.values(s.itemMembers).some((im) => im.card_id === c.id && f.members.includes(im.user_id))
  )
    return false;
  if (f.due.length) {
    const due = c.due_date ? new Date(c.due_date) : null;
    const ok = f.due.some((d) => {
      if (d === "none") return !due;
      if (!due) return false;
      if (d === "complete") return c.due_complete;
      if (c.due_complete) return false;
      if (d === "overdue") return isPast(due);
      return !isPast(due) && differenceInHours(due, new Date()) < 24; // soon
    });
    if (!ok) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------
export const useSortedLists = () =>
  useBoard(useShallow((s) => Object.values(s.lists).filter((l) => !l.archived_at).sort(byPosition)));

/** Visible cards of a list (not archived, matching the active filter). */
export const useListCards = (listId: string) =>
  useBoard(
    useShallow((s) =>
      Object.values(s.cards)
        .filter((c) => c.list_id === listId && !c.archived_at && matchesFilter(s, c))
        .sort(byPosition),
    ),
  );

export const useCardLabels = (cardId: string) =>
  useBoard(
    useShallow((s) =>
      Object.values(s.cardLabels)
        .filter((cl) => cl.card_id === cardId)
        .map((cl) => s.labels[cl.label_id])
        .filter(Boolean),
    ),
  );

export const useCardMemberIds = (cardId: string) =>
  useBoard(
    useShallow((s) =>
      Object.values(s.cardMembers)
        .filter((cm) => cm.card_id === cardId)
        .map((cm) => cm.user_id),
    ),
  );

export const useMembers = () => useBoard(useShallow((s) => Object.values(s.members)));

export const useLabels = () =>
  useBoard(
    useShallow((s) =>
      Object.values(s.labels).sort((a, b) => (a.color + (a.name ?? "")).localeCompare(b.color + (b.name ?? ""))),
    ),
  );

export const useChecklists = (cardId: string) =>
  useBoard(useShallow((s) => Object.values(s.checklists).filter((c) => c.card_id === cardId).sort(byPosition)));

export const useChecklistItems = (checklistId: string) =>
  useBoard(
    useShallow((s) =>
      Object.values(s.checklistItems)
        .filter((i) => i.checklist_id === checklistId)
        .sort(byPosition),
    ),
  );

export const useItemMemberIds = (itemId: string) =>
  useBoard(
    useShallow((s) =>
      Object.values(s.itemMembers)
        .filter((m) => m.item_id === itemId)
        .map((m) => m.user_id),
    ),
  );

/** Open checklist items on a card assigned to me. */
export const useMyOpenItemCount = (cardId: string) =>
  useBoard((s) => {
    let n = 0;
    for (const m of Object.values(s.itemMembers)) {
      if (m.card_id === cardId && m.user_id === s.me && s.checklistItems[m.item_id] && !s.checklistItems[m.item_id].completed) n++;
    }
    return n;
  });

export const useComments = (cardId: string) =>
  useBoard(
    useShallow((s) =>
      Object.values(s.comments)
        .filter((c) => c.card_id === cardId)
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    ),
  );

export const useAttachments = (cardId: string) =>
  useBoard(
    useShallow((s) =>
      Object.values(s.attachments)
        .filter((a) => a.card_id === cardId)
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    ),
  );

/** Badge counts for a card tile: [checklistDone, checklistTotal, comments, attachments]. */
export const useCardBadges = (cardId: string) =>
  useBoard(
    useShallow((s) => {
      const lists = new Set(Object.values(s.checklists).filter((c) => c.card_id === cardId).map((c) => c.id));
      let done = 0;
      let total = 0;
      if (lists.size) {
        for (const i of Object.values(s.checklistItems)) {
          if (lists.has(i.checklist_id)) {
            total++;
            if (i.completed) done++;
          }
        }
      }
      let comments = 0;
      for (const c of Object.values(s.comments)) if (c.card_id === cardId) comments++;
      let attachments = 0;
      for (const a of Object.values(s.attachments)) if (a.card_id === cardId) attachments++;
      return [done, total, comments, attachments];
    }),
  );

export function sortedCardsOf(listId: string, excludeId?: string) {
  return Object.values(boardState().cards)
    .filter((c) => c.list_id === listId && !c.archived_at && c.id !== excludeId)
    .sort(byPosition);
}

export function sortedLists(excludeId?: string) {
  return Object.values(boardState().lists)
    .filter((l) => !l.archived_at && l.id !== excludeId)
    .sort(byPosition);
}

export const memberName = (m?: BoardMember) => m?.profile?.full_name ?? m?.profile?.email ?? "Someone";

/** Other users currently viewing this card (presence). */
export const useCardViewers = (cardId: string) =>
  useBoard(useShallow((s) => s.presence.filter((p) => p.card_id === cardId && p.user_id !== s.me)));
