"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createStore, useStore, type StoreApi } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { Board, BoardMember, BoardSnapshot, Card, CardLabel, Label, List, Patch } from "@/lib/types";
import { byPosition } from "@/lib/positions";

type Maps = {
  lists: Record<string, List>;
  cards: Record<string, Card>;
  labels: Record<string, Label>;
  cardLabels: Record<string, CardLabel>;
  members: Record<string, BoardMember>;
};

export type BoardState = Maps & {
  board: Board;
  me: string;
  deleted: boolean;
  /** Single entry point for local optimistic changes, server results and realtime events. */
  applyPatch: (p: Patch) => void;
};

const cardLabelKey = (r: { card_id: string; label_id: string }) => `${r.card_id}:${r.label_id}`;

function indexBy<T>(rows: T[], key: (r: T) => string) {
  const out: Record<string, T> = {};
  for (const r of rows) out[key(r)] = r;
  return out;
}

const TABLES: Record<string, { map: keyof Maps; key: (r: Record<string, unknown>) => string }> = {
  lists: { map: "lists", key: (r) => r.id as string },
  cards: { map: "cards", key: (r) => r.id as string },
  labels: { map: "labels", key: (r) => r.id as string },
  card_labels: { map: "cardLabels", key: (r) => cardLabelKey(r as CardLabel) },
  board_members: { map: "members", key: (r) => r.user_id as string },
};

function createBoardStore(s: BoardSnapshot, me: string) {
  return createStore<BoardState>()((set) => ({
    board: s.board,
    me,
    deleted: false,
    lists: indexBy(s.lists, (r) => r.id),
    cards: indexBy(s.cards, (r) => r.id),
    labels: indexBy(s.labels, (r) => r.id),
    cardLabels: indexBy(s.cardLabels, cardLabelKey),
    members: indexBy(s.members, (r) => r.user_id),

    applyPatch: ({ table, operation, record, old_record }) =>
      set((state) => {
        if (table === "boards") {
          if (operation === "DELETE") return { deleted: true };
          return record ? { board: { ...state.board, ...(record as Partial<Board>) } } : {};
        }
        const t = TABLES[table];
        if (!t) return {};
        const map = { ...(state[t.map] as Record<string, unknown>) };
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
  children,
}: {
  snapshot: BoardSnapshot;
  me: string;
  children: React.ReactNode;
}) {
  const [store] = useState(() => createBoardStore(snapshot, me));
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

/** Current state of the mounted board (event handlers only). */
export function boardState(): BoardState {
  if (!active) throw new Error("no active board");
  return active.getState();
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------
export const useSortedLists = () =>
  useBoard(useShallow((s) => Object.values(s.lists).filter((l) => !l.archived_at).sort(byPosition)));

export const useListCards = (listId: string) =>
  useBoard(
    useShallow((s) =>
      Object.values(s.cards)
        .filter((c) => c.list_id === listId && !c.archived_at)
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

export const useMembers = () => useBoard(useShallow((s) => Object.values(s.members)));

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
