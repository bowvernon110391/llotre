"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { subscribeTopic } from "@/lib/realtime-hub";
import { backgroundTileCss, type BackgroundUpload } from "@/lib/backgrounds";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errors";
import { StarIcon } from "@/components/icons";
import { CreateBoardDialog } from "./create-board-dialog";

export type BoardTile = {
  id: string;
  title: string;
  background: string;
  upload: BackgroundUpload | null;
  owned: boolean;
  starred: boolean;
};

export function BoardGrid({ boards, userId }: { boards: BoardTile[]; userId: string }) {
  const router = useRouter();
  // local/live star changes on top of the server props (props refresh on router.refresh())
  const [starOverride, setStarOverride] = useState<Map<string, boolean>>(() => new Map());
  const stars = new Set(boards.filter((b) => starOverride.get(b.id) ?? b.starred).map((b) => b.id));
  const [creating, setCreating] = useState(false);
  const setStar = (id: string, on: boolean) => setStarOverride((m) => new Map(m).set(id, on));

  // Live: added to / removed from a board, board renamed or deleted, stars from other tabs.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 300); // coalesce bursts (e.g. board delete)
    };
    const unsubscribe = subscribeTopic(`user:${userId}`, {
      onMessage: (m) => {
        if (m.table === "board_stars") {
          const id = (m.record ?? m.old_record)?.board_id as string | undefined;
          if (id) setStar(id, m.operation !== "DELETE");
        } else if (m.table === "board_members" || m.table === "boards") {
          refresh();
        }
      },
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [userId, router]);

  async function toggleStar(id: string) {
    const supabase = getSupabaseBrowser();
    const on = !stars.has(id);
    setStar(id, on);
    const { error } = on
      ? await supabase.from("board_stars").insert({ board_id: id })
      : await supabase.from("board_stars").delete().eq("board_id", id);
    if (error) {
      toast(`Couldn't update star: ${friendlyError(error)}`, "error");
      setStar(id, !on);
    }
  }

  const starredBoards = boards.filter((b) => stars.has(b.id));
  const owned = boards.filter((b) => b.owned);
  const shared = boards.filter((b) => !b.owned);

  const section = (title: string, list: BoardTile[], withCreate = false) =>
    list.length || withCreate ? (
      <section className="mb-10">
        <h2 className="mb-3 text-base font-semibold text-slate-700 dark:text-slate-300">{title}</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {list.map((b) => (
            <li key={b.id} className="group relative">
              <Link
                href={`/boards/${b.id}`}
                style={{ background: backgroundTileCss(b.background, b.upload) }}
                className="block h-24 rounded-md p-3 font-semibold text-white shadow-sm transition hover:brightness-90"
              >
                <span className="line-clamp-2 drop-shadow">{b.title}</span>
              </Link>
              <button
                aria-label={stars.has(b.id) ? "Unstar board" : "Star board"}
                onClick={() => toggleStar(b.id)}
                className={`absolute bottom-2 right-2 rounded p-1 text-white transition hover:scale-110 ${
                  stars.has(b.id) ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                }`}
              >
                <StarIcon filled={stars.has(b.id)} className={stars.has(b.id) ? "text-yellow-300" : ""} />
              </button>
            </li>
          ))}
          {withCreate ? (
            <li>
              <button
                onClick={() => setCreating(true)}
                className="flex h-24 w-full items-center justify-center rounded-md bg-slate-200 text-sm text-slate-700 transition hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Create new board
              </button>
            </li>
          ) : null}
        </ul>
      </section>
    ) : null;

  return (
    <>
      {section("Starred boards", starredBoards)}
      {section("Your boards", owned, true)}
      {section("Shared with you", shared)}
      {creating ? <CreateBoardDialog onClose={() => setCreating(false)} /> : null}
    </>
  );
}
