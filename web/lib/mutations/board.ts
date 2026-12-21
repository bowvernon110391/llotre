"use client";

import { getSupabaseBrowser } from "@/lib/supabase/client";
import { boardState, rowKey, sortedCardsOf, sortedLists } from "@/lib/store/board-store";
import { beginWrite, endWrite } from "@/lib/pending";
import { keyBetween } from "@/lib/positions";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errors";
import type { Board, Card, List, Patch } from "@/lib/types";

const db = () => getSupabaseBrowser();
const now = () => new Date().toISOString();

type PgError = { message: string; code?: string } | null;

/** Admin peeking at a board they aren't a member of: refuse writes up front. */
export function blockIfReadOnly(): boolean {
  if (!boardState().readOnly) return false;
  toast("View only: you're not a member of this board.", "error");
  return true;
}

/**
 * Optimistic mutation: apply `optimistic` patches, run `request`, and on failure
 * apply `rollback` patches and show an error. Server rows (if returned) are merged.
 */
export async function mutate(
  optimistic: Patch[],
  rollback: Patch[],
  request: () => PromiseLike<{ error: PgError; data?: unknown }>,
  serverTable?: string,
): Promise<boolean> {
  const { applyPatch } = boardState();
  if (blockIfReadOnly()) {
    // undo anything the caller already applied locally (e.g. a drag)
    rollback.forEach(applyPatch);
    return false;
  }
  // Rows touched by this write: realtime echoes for them are held until it settles.
  const keys = [
    ...new Set(
      [...optimistic, ...rollback]
        .map((p) => rowKey(p.table, p.record ?? p.old_record))
        .filter((k): k is string => !!k),
    ),
  ];
  beginWrite(keys);
  try {
    optimistic.forEach(applyPatch);
    let res: { error: PgError; data?: unknown };
    try {
      res = await request();
    } catch (e) {
      // Network failure / aborted fetch: supabase-js usually returns { error }, but not always.
      res = { error: { message: e instanceof Error ? e.message : String(e) } };
    }
    const { error, data } = res;
    if (error) {
      console.error("write failed", error);
      rollback.forEach(applyPatch);
      toast(`Couldn't save: ${friendlyError(error)}`, "error");
      return false;
    }
    if (serverTable && data && typeof data === "object" && !Array.isArray(data)) {
      applyPatch({ table: serverTable, operation: "UPDATE", record: data as Record<string, unknown> });
    }
    return true;
  } finally {
    endWrite(keys);
  }
}

export const upsert = (table: string, record: object): Patch => ({
  table,
  operation: "UPDATE",
  record: record as Record<string, unknown>,
});
export const remove = (table: string, record: object): Patch => ({
  table,
  operation: "DELETE",
  old_record: record as Record<string, unknown>,
});

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------
export function updateBoard(id: string, fields: Partial<Pick<Board, "title" | "background" | "archived_at">>) {
  const before = boardState().board;
  if (!before) return Promise.resolve(false);
  const prev = Object.fromEntries(Object.keys(fields).map((k) => [k, before[k as keyof Board]]));
  return mutate(
    [upsert("boards", fields)],
    [upsert("boards", prev)],
    () => db().from("boards").update(fields).eq("id", id),
  );
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------
export function createList(boardId: string, title: string) {
  const lists = sortedLists();
  const row: List = {
    id: crypto.randomUUID(),
    board_id: boardId,
    title,
    position: keyBetween(lists.at(-1)?.position, null),
    archived_at: null,
    created_at: now(),
    updated_at: now(),
  };
  return mutate(
    [upsert("lists", row)],
    [remove("lists", row)],
    () =>
      db()
        .from("lists")
        .insert({ id: row.id, board_id: row.board_id, title: row.title, position: row.position })
        .select()
        .single(),
    "lists",
  );
}

export function updateList(id: string, fields: Partial<Pick<List, "title" | "position" | "archived_at">>) {
  const before = boardState().lists[id];
  if (!before) return Promise.resolve(false);
  const prev = { id, ...Object.fromEntries(Object.keys(fields).map((k) => [k, before[k as keyof List]])) };
  return mutate(
    [upsert("lists", { id, ...fields })],
    [upsert("lists", prev)],
    () => db().from("lists").update(fields).eq("id", id),
  );
}

export function deleteList(id: string) {
  const s = boardState();
  const before = s.lists[id];
  if (!before) return Promise.resolve(false);
  const cards = Object.values(s.cards).filter((c) => c.list_id === id);
  return mutate(
    [remove("lists", before), ...cards.map((c) => remove("cards", c))],
    [upsert("lists", before), ...cards.map((c) => upsert("cards", c))],
    () => db().from("lists").delete().eq("id", id),
  );
}

/** Persist a list move whose new position is already in the store. */
export function persistListMove(id: string, original: List) {
  const cur = boardState().lists[id];
  if (!cur || cur.position === original.position) return Promise.resolve(true);
  return mutate([], [upsert("lists", original)], () =>
    db().from("lists").update({ position: cur.position }).eq("id", id),
  );
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------
export function createCard(listId: string, title: string, atTop = false) {
  const list = boardState().lists[listId];
  if (!list) return Promise.resolve(false);
  const cards = sortedCardsOf(listId);
  const position = atTop
    ? keyBetween(null, cards[0]?.position)
    : keyBetween(cards.at(-1)?.position, null);
  const row: Card = {
    id: crypto.randomUUID(),
    list_id: listId,
    board_id: list.board_id,
    title,
    description: null,
    position,
    cover_color: null,
    cover_attachment_id: null,
    due_date: null,
    due_complete: false,
    completed: false,
    archived_at: null,
    created_by: null,
    created_at: now(),
    updated_at: now(),
  };
  return mutate(
    [upsert("cards", row)],
    [remove("cards", row)],
    () =>
      db()
        .from("cards")
        .insert({ id: row.id, list_id: listId, board_id: row.board_id, title, position })
        .select()
        .single(),
    "cards",
  );
}

export function updateCard(
  id: string,
  fields: Partial<
    Pick<
      Card,
      "title" | "description" | "archived_at" | "due_date" | "due_complete" | "completed" | "cover_color" | "cover_attachment_id"
    >
  >,
) {
  const before = boardState().cards[id];
  if (!before) return Promise.resolve(false);
  const prev = { id, ...Object.fromEntries(Object.keys(fields).map((k) => [k, before[k as keyof Card]])) };
  return mutate(
    [upsert("cards", { id, ...fields })],
    [upsert("cards", prev)],
    () => db().from("cards").update(fields).eq("id", id),
  );
}

export function deleteCard(id: string) {
  const before = boardState().cards[id];
  if (!before) return Promise.resolve(false);
  return mutate([remove("cards", before)], [upsert("cards", before)], () =>
    db().from("cards").delete().eq("id", id),
  );
}

/** Persist a card move whose new list/position is already in the store (set during drag). */
export function persistCardMove(id: string, original: Card) {
  const cur = boardState().cards[id];
  if (!cur) return Promise.resolve(false);
  if (cur.list_id === original.list_id && cur.position === original.position) return Promise.resolve(true);
  return mutate([], [upsert("cards", original)], () =>
    db().from("cards").update({ list_id: cur.list_id, position: cur.position }).eq("id", id),
  );
}

/** Move a card via menu (not drag): to the end of `listId`. */
export function moveCardToList(id: string, listId: string) {
  const before = boardState().cards[id];
  if (!before) return Promise.resolve(false);
  const position = keyBetween(sortedCardsOf(listId, id).at(-1)?.position, null);
  return mutate(
    [upsert("cards", { id, list_id: listId, position })],
    [upsert("cards", before)],
    () => db().from("cards").update({ list_id: listId, position }).eq("id", id),
  );
}
