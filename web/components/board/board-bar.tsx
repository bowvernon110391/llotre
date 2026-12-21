"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useBoard, useMembers } from "@/lib/store/board-store";
import { updateBoard } from "@/lib/mutations/board";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { InlineEdit } from "@/components/inline-edit";
import { Avatar } from "@/components/avatar";
import { SettingsIcon, StarIcon } from "@/components/icons";
import { ActivityButton, ArchiveButton, FilterButton } from "./board-tools";

export function BoardBar({ starred: initialStarred }: { starred: boolean }) {
  const router = useRouter();
  const board = useBoard((s) => s.board);
  const deleted = useBoard((s) => s.deleted);
  const members = useMembers();
  const [starred, setStarred] = useState(initialStarred);

  useEffect(() => {
    if (deleted) {
      toast("This board was deleted.");
      router.replace("/boards");
    }
  }, [deleted, router]);

  async function toggleStar() {
    const on = !starred;
    setStarred(on);
    const supabase = getSupabaseBrowser();
    const { error } = on
      ? await supabase.from("board_stars").insert({ board_id: board.id })
      : await supabase.from("board_stars").delete().eq("board_id", board.id);
    if (error) {
      setStarred(!on);
      toast(`Couldn't update star: ${error.message}`, "error");
    }
  }

  return (
    <>
      <InlineEdit
        value={board.title}
        ariaLabel="Board title"
        onSave={(title) => updateBoard(board.id, { title })}
        className="max-w-[40vw] rounded px-2 py-1 text-base font-bold hover:bg-white/20"
        inputClassName="w-64 max-w-[50vw] rounded px-2 py-1 text-base font-bold text-slate-900"
      />
      <button
        aria-label={starred ? "Unstar board" : "Star board"}
        onClick={toggleStar}
        className="rounded p-1.5 hover:bg-white/20"
      >
        <StarIcon filled={starred} className={starred ? "text-yellow-300" : ""} />
      </button>
      <div className="ml-auto flex items-center gap-0.5">
        <FilterButton />
        <ActivityButton />
        <ArchiveButton />
        <div className="mx-2 hidden -space-x-1.5 md:flex">
          {members.slice(0, 6).map((m) => (
            <Avatar
              key={m.user_id}
              name={m.profile?.full_name ?? m.profile?.email ?? "?"}
              url={m.profile?.avatar_url}
              size={26}
            />
          ))}
          {members.length > 6 ? (
            <span className="ml-2 text-xs">+{members.length - 6}</span>
          ) : null}
        </div>
        <Link
          href={`/boards/${board.id}/settings`}
          aria-label="Settings"
          title="Board settings"
          className="flex items-center gap-1.5 rounded px-2 py-1.5 text-sm font-medium hover:bg-white/20"
        >
          <SettingsIcon />
          <span className="hidden lg:inline">Settings</span>
        </Link>
      </div>
    </>
  );
}
