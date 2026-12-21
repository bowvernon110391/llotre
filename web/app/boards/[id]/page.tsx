import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CardModalHost } from "@/components/card/card-modal-host";
import { requireApproved } from "@/lib/auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { backgroundCss } from "@/lib/backgrounds";
import { AppHeader } from "@/components/app-header";
import { BoardStoreProvider } from "@/lib/store/board-store";
import { BoardBar } from "@/components/board/board-bar";
import { BoardCanvas } from "@/components/board/board-canvas";
import type { BoardMember, BoardSnapshot } from "@/lib/types";

export default async function BoardPage({ params }: PageProps<"/boards/[id]">) {
  const { id } = await params;
  const profile = await requireApproved();
  const supabase = await getSupabaseServer();

  const { data: board } = await supabase.from("boards").select("*").eq("id", id).maybeSingle();
  if (!board) notFound();

  // Archived lists/cards are loaded too (hidden by selectors) so deep links & restore work.
  const [lists, cards, labels, cardLabels, members, cardMembers, checklists, items, comments, attachments, star] =
    await Promise.all([
      supabase.from("lists").select("*").eq("board_id", id),
      supabase.from("cards").select("*").eq("board_id", id),
      supabase.from("labels").select("*").eq("board_id", id),
      supabase.from("card_labels").select("*").eq("board_id", id),
      supabase
        .from("board_members")
        .select("*, profile:profiles(id, email, full_name, avatar_url)")
        .eq("board_id", id),
      supabase.from("card_members").select("*").eq("board_id", id),
      supabase.from("checklists").select("*").eq("board_id", id),
      supabase.from("checklist_items").select("*").eq("board_id", id),
      supabase.from("comments").select("*").eq("board_id", id),
      supabase.from("attachments").select("*").eq("board_id", id),
      supabase.from("board_stars").select("board_id").eq("board_id", id).eq("user_id", profile.id).maybeSingle(),
    ]);

  const snapshot: BoardSnapshot = {
    board,
    lists: lists.data ?? [],
    cards: cards.data ?? [],
    labels: labels.data ?? [],
    cardLabels: cardLabels.data ?? [],
    members: (members.data ?? []) as BoardMember[],
    cardMembers: cardMembers.data ?? [],
    checklists: checklists.data ?? [],
    checklistItems: items.data ?? [],
    comments: comments.data ?? [],
    attachments: attachments.data ?? [],
  };

  return (
    <BoardStoreProvider key={id} snapshot={snapshot} me={profile.id}>
      <div className="flex h-dvh flex-col overflow-hidden" style={{ background: backgroundCss(board.background) }}>
        <AppHeader profile={profile} translucent>
          <BoardBar starred={!!star.data} />
        </AppHeader>
        <BoardCanvas />
      </div>
      <Suspense fallback={null}>
        <CardModalHost />
      </Suspense>
    </BoardStoreProvider>
  );
}
