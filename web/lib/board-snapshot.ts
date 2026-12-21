import type { SupabaseClient } from "@supabase/supabase-js";
import type { Board, BoardMember, BoardSnapshot } from "@/lib/types";

/**
 * Load everything the board view needs. Works with the server (cookie) client and the
 * browser client alike — RLS decides what's visible. Archived rows are included
 * (selectors hide them) so deep links and restore work.
 */
export async function loadBoardSnapshot(supabase: SupabaseClient, id: string): Promise<BoardSnapshot | null> {
  const { data: board } = await supabase.from("boards").select("*").eq("id", id).maybeSingle();
  if (!board) return null;

  const [lists, cards, labels, cardLabels, members, cardMembers, checklists, items, itemMembers, comments, attachments] =
    await Promise.all([
      supabase.from("lists").select("*").eq("board_id", id),
      supabase.from("cards").select("*").eq("board_id", id),
      supabase.from("labels").select("*").eq("board_id", id),
      supabase.from("card_labels").select("*").eq("board_id", id),
      supabase.from("board_members").select("*, profile:profiles(id, email, full_name, avatar_url)").eq("board_id", id),
      supabase.from("card_members").select("*").eq("board_id", id),
      supabase.from("checklists").select("*").eq("board_id", id),
      supabase.from("checklist_items").select("*").eq("board_id", id),
      supabase.from("checklist_item_members").select("*").eq("board_id", id),
      supabase.from("comments").select("*").eq("board_id", id),
      supabase.from("attachments").select("*").eq("board_id", id),
    ]);

  return {
    board: board as Board,
    lists: lists.data ?? [],
    cards: cards.data ?? [],
    labels: labels.data ?? [],
    cardLabels: cardLabels.data ?? [],
    members: (members.data ?? []) as BoardMember[],
    cardMembers: cardMembers.data ?? [],
    checklists: checklists.data ?? [],
    checklistItems: items.data ?? [],
    itemMembers: itemMembers.data ?? [],
    comments: comments.data ?? [],
    attachments: attachments.data ?? [],
  };
}
