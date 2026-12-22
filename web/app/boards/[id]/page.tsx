import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CardModalHost } from "@/components/card/card-modal-host";
import { requireApproved } from "@/lib/auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { BoardShell } from "@/components/board/board-shell";
import { AppHeader } from "@/components/app-header";
import { BoardStoreProvider } from "@/lib/store/board-store";
import { BoardBar } from "@/components/board/board-bar";
import { BoardMenu } from "@/components/board/board-menu";
import { BoardCanvas } from "@/components/board/board-canvas";
import { loadBoardSnapshot } from "@/lib/board-snapshot";
import { BoardRealtime } from "@/components/board/board-realtime";

export default async function BoardPage({ params }: PageProps<"/boards/[id]">) {
  const { id } = await params;
  const profile = await requireApproved();
  const supabase = await getSupabaseServer();

  const [snapshot, star] = await Promise.all([
    loadBoardSnapshot(supabase, id),
    supabase.from("board_stars").select("board_id").eq("board_id", id).eq("user_id", profile.id).maybeSingle(),
  ]);
  if (!snapshot) notFound();

  return (
    <BoardStoreProvider key={id} snapshot={snapshot} me={profile.id} starred={!!star.data} animate={profile.animate_backgrounds}>
      <BoardShell>
        <AppHeader profile={profile} translucent menu={<BoardMenu />}>
          <BoardBar />
        </AppHeader>
        <BoardCanvas />
      </BoardShell>
      <Suspense fallback={null}>
        <CardModalHost />
        <BoardRealtime profile={{ id: profile.id, name: profile.full_name ?? profile.email, avatar_url: profile.avatar_url }} />
      </Suspense>
    </BoardStoreProvider>
  );
}
