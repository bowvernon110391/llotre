import Link from "next/link";
import { notFound } from "next/navigation";
import { requireApproved } from "@/lib/auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { AppHeader } from "@/components/app-header";
import type { BoardMember } from "@/lib/types";
import { BoardSettings, type Invite } from "./board-settings";

export default async function BoardSettingsPage({ params }: PageProps<"/boards/[id]/settings">) {
  const { id } = await params;
  const profile = await requireApproved();
  const supabase = await getSupabaseServer();

  const { data: board } = await supabase.from("boards").select("*").eq("id", id).maybeSingle();
  if (!board) notFound();

  const [members, invites] = await Promise.all([
    supabase
      .from("board_members")
      .select("*, profile:profiles(id, email, full_name, avatar_url)")
      .eq("board_id", id)
      .order("created_at"),
    supabase.from("board_invites").select("id, email, accepted_at, created_at").eq("board_id", id).is("accepted_at", null),
  ]);
  // admins can read any board (read-only peek), but settings are members-only
  if (!members.data?.some((m) => m.user_id === profile.id)) notFound();

  return (
    <div className="flex flex-1 flex-col bg-slate-50 dark:bg-slate-950">
      <AppHeader profile={profile}>
        <Link href={`/boards/${id}`} className="truncate rounded px-2 py-1 text-sm font-medium hover:bg-white/20">
          ← {board.title}
        </Link>
      </AppHeader>
      <main className="mx-auto w-full max-w-3xl p-4 sm:p-8">
        <BoardSettings
          board={board}
          me={profile.id}
          animate={profile.animate_backgrounds}
          isOwner={board.owner_id === profile.id}
          members={(members.data ?? []) as BoardMember[]}
          invites={(invites.data ?? []) as Invite[]}
        />
      </main>
    </div>
  );
}
