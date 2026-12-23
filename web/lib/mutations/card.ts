"use client";

import { getSupabaseBrowser } from "@/lib/supabase/client";
import { boardState, pairKey } from "@/lib/store/board-store";
import { keyBetween, byPosition } from "@/lib/positions";
import type { Checklist, ChecklistItem, Comment, Label } from "@/lib/types";
import { mutate, remove, upsert } from "./board";

const db = () => getSupabaseBrowser();
const now = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------
export const LABEL_COLORS = [
  "#4bce97", "#f5cd47", "#fea362", "#f87168", "#9f8fef", "#579dff",
  "#6cc3e0", "#94c748", "#e774bb", "#8590a2", "#1f845a", "#946f00",
  "#c25100", "#c9372c", "#6e5dc6", "#0c66e4",
];

export function createLabel(name: string | null, color: string) {
  const row: Label = { id: crypto.randomUUID(), board_id: boardState().board.id, name, color };
  return mutate([upsert("labels", row)], [remove("labels", row)], () => db().from("labels").insert(row));
}

export function updateLabel(id: string, fields: Partial<Pick<Label, "name" | "color">>) {
  const before = boardState().labels[id];
  if (!before) return Promise.resolve(false);
  return mutate([upsert("labels", { id, ...fields })], [upsert("labels", before)], () =>
    db().from("labels").update(fields).eq("id", id),
  );
}

export function deleteLabel(id: string) {
  const s = boardState();
  const before = s.labels[id];
  if (!before) return Promise.resolve(false);
  const links = Object.values(s.cardLabels).filter((cl) => cl.label_id === id);
  return mutate(
    [remove("labels", before), ...links.map((l) => remove("card_labels", l))],
    [upsert("labels", before), ...links.map((l) => upsert("card_labels", l))],
    () => db().from("labels").delete().eq("id", id),
  );
}

export function toggleCardLabel(cardId: string, labelId: string) {
  const s = boardState();
  const existing = s.cardLabels[pairKey(cardId, labelId)];
  if (existing) {
    return mutate([remove("card_labels", existing)], [upsert("card_labels", existing)], () =>
      db().from("card_labels").delete().eq("card_id", cardId).eq("label_id", labelId),
    );
  }
  const row = { card_id: cardId, label_id: labelId, board_id: s.board.id };
  return mutate([upsert("card_labels", row)], [remove("card_labels", row)], () =>
    db().from("card_labels").insert({ card_id: cardId, label_id: labelId }),
  );
}

// ---------------------------------------------------------------------------
// Card members (assignees)
// ---------------------------------------------------------------------------
export function toggleCardMember(cardId: string, userId: string) {
  const s = boardState();
  const existing = s.cardMembers[pairKey(cardId, userId)];
  if (existing) {
    return mutate([remove("card_members", existing)], [upsert("card_members", existing)], () =>
      db().from("card_members").delete().eq("card_id", cardId).eq("user_id", userId),
    );
  }
  const row = { card_id: cardId, user_id: userId, board_id: s.board.id, created_at: now() };
  return mutate([upsert("card_members", row)], [remove("card_members", row)], () =>
    db().from("card_members").insert({ card_id: cardId, user_id: userId }),
  );
}

// ---------------------------------------------------------------------------
// Checklists
// ---------------------------------------------------------------------------
export function createChecklist(cardId: string, title: string) {
  const s = boardState();
  const last = Object.values(s.checklists).filter((c) => c.card_id === cardId).sort(byPosition).at(-1);
  const row: Checklist = {
    id: crypto.randomUUID(),
    card_id: cardId,
    board_id: s.board.id,
    title,
    position: keyBetween(last?.position, null),
  };
  return mutate([upsert("checklists", row)], [remove("checklists", row)], () =>
    db().from("checklists").insert({ id: row.id, card_id: cardId, title, position: row.position }),
  );
}

export function renameChecklist(id: string, title: string) {
  const before = boardState().checklists[id];
  if (!before) return Promise.resolve(false);
  return mutate([upsert("checklists", { id, title })], [upsert("checklists", before)], () =>
    db().from("checklists").update({ title }).eq("id", id),
  );
}

export function deleteChecklist(id: string) {
  const s = boardState();
  const before = s.checklists[id];
  if (!before) return Promise.resolve(false);
  const items = Object.values(s.checklistItems).filter((i) => i.checklist_id === id);
  return mutate(
    [remove("checklists", before), ...items.map((i) => remove("checklist_items", i))],
    [upsert("checklists", before), ...items.map((i) => upsert("checklist_items", i))],
    () => db().from("checklists").delete().eq("id", id),
  );
}

export function addChecklistItem(checklistId: string, text: string) {
  const s = boardState();
  const last = Object.values(s.checklistItems)
    .filter((i) => i.checklist_id === checklistId)
    .sort(byPosition)
    .at(-1);
  const row: ChecklistItem = {
    id: crypto.randomUUID(),
    checklist_id: checklistId,
    board_id: s.board.id,
    text,
    completed: false,
    position: keyBetween(last?.position, null),
    due_date: null,
  };
  return mutate([upsert("checklist_items", row)], [remove("checklist_items", row)], () =>
    db().from("checklist_items").insert({ id: row.id, checklist_id: checklistId, text, position: row.position }),
  );
}

export function updateChecklistItem(id: string, fields: Partial<Pick<ChecklistItem, "text" | "completed" | "due_date">>) {
  const before = boardState().checklistItems[id];
  if (!before) return Promise.resolve(false);
  return mutate([upsert("checklist_items", { id, ...fields })], [upsert("checklist_items", before)], () =>
    db().from("checklist_items").update(fields).eq("id", id),
  );
}

/** Persist an item move whose new checklist/position is already in the store (set during drag). */
export function persistChecklistItemMove(id: string, original: Pick<ChecklistItem, "id" | "checklist_id" | "position">) {
  const cur = boardState().checklistItems[id];
  if (!cur) return Promise.resolve(false);
  if (cur.checklist_id === original.checklist_id && cur.position === original.position) return Promise.resolve(true);
  return mutate([], [upsert("checklist_items", original)], () =>
    db().from("checklist_items").update({ checklist_id: cur.checklist_id, position: cur.position }).eq("id", id),
  );
}

export function deleteChecklistItem(id: string) {
  const s = boardState();
  const before = s.checklistItems[id];
  if (!before) return Promise.resolve(false);
  const assignees = Object.values(s.itemMembers).filter((m) => m.item_id === id);
  return mutate(
    [remove("checklist_items", before), ...assignees.map((m) => remove("checklist_item_members", m))],
    [upsert("checklist_items", before), ...assignees.map((m) => upsert("checklist_item_members", m))],
    () => db().from("checklist_items").delete().eq("id", id),
  );
}

/** Assign / unassign a board member on a checklist item. */
export function toggleItemMember(itemId: string, userId: string) {
  const s = boardState();
  const existing = s.itemMembers[pairKey(itemId, userId)];
  if (existing) {
    return mutate([remove("checklist_item_members", existing)], [upsert("checklist_item_members", existing)], () =>
      db().from("checklist_item_members").delete().eq("item_id", itemId).eq("user_id", userId),
    );
  }
  const item = s.checklistItems[itemId];
  const cardId = item ? s.checklists[item.checklist_id]?.card_id : undefined;
  if (!cardId) return Promise.resolve(false);
  const row = { item_id: itemId, user_id: userId, board_id: s.board.id, card_id: cardId, created_at: now() };
  return mutate([upsert("checklist_item_members", row)], [remove("checklist_item_members", row)], () =>
    db().from("checklist_item_members").insert({ item_id: itemId, user_id: userId }),
  );
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------
export function addComment(cardId: string, body: string) {
  const s = boardState();
  const ts = now();
  const row: Comment = {
    id: crypto.randomUUID(),
    card_id: cardId,
    board_id: s.board.id,
    author_id: s.me,
    body,
    created_at: ts,
    updated_at: ts,
  };
  return mutate([upsert("comments", row)], [remove("comments", row)], () =>
    db().from("comments").insert({ id: row.id, card_id: cardId, body }),
  );
}

export function editComment(id: string, body: string) {
  const before = boardState().comments[id];
  if (!before) return Promise.resolve(false);
  return mutate([upsert("comments", { id, body, updated_at: now() })], [upsert("comments", before)], () =>
    db().from("comments").update({ body }).eq("id", id),
  );
}

export function deleteComment(id: string) {
  const before = boardState().comments[id];
  if (!before) return Promise.resolve(false);
  return mutate([remove("comments", before)], [upsert("comments", before)], () =>
    db().from("comments").delete().eq("id", id),
  );
}
