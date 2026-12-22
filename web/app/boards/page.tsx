import { requireApproved } from "@/lib/auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { AppHeader } from "@/components/app-header";
import { BoardGrid, type BoardTile } from "./board-grid";

export default async function BoardsPage() {
  const profile = await requireApproved();
  const supabase = await getSupabaseServer();
  const [{ data: boards }, { data: stars }] = await Promise.all([
    supabase
      .from("boards")
      // only boards I'm a member of (admins can read every board via RLS; those live on /admin)
      .select("id, title, background, background_upload, owner_id, created_at, board_members!inner(user_id)")
      .eq("board_members.user_id", profile.id)
      .is("archived_at", null)
      .order("created_at"),
    supabase.from("board_stars").select("board_id").eq("user_id", profile.id),
  ]);

  const starred = new Set((stars ?? []).map((s) => s.board_id as string));
  const tiles: BoardTile[] = (boards ?? []).map((b) => ({
    id: b.id,
    title: b.title,
    background: b.background,
    upload: b.background_upload,
    owned: b.owner_id === profile.id,
    starred: starred.has(b.id),
  }));

  return (
    <div className="flex flex-1 flex-col bg-slate-50 dark:bg-slate-950">
      <AppHeader profile={profile} />
      <main className="mx-auto w-full max-w-6xl p-4 sm:p-8">
        <BoardGrid boards={tiles} userId={profile.id} />
      </main>
    </div>
  );
}
