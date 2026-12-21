"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useShallow } from "zustand/react/shallow";
import { useBoard, useMembers } from "@/lib/store/board-store";
import { updateBoard } from "@/lib/mutations/board";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { subscribeTopic } from "@/lib/realtime-hub";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errors";
import { InlineEdit } from "@/components/inline-edit";
import { Avatar } from "@/components/avatar";
import { SettingsIcon, ShareIcon, StarIcon } from "@/components/icons";
import { ActivityButton, ArchiveButton, FilterButton } from "./board-tools";
import { ShareLinkPanel } from "./share-link-panel";
import { Popover } from "@/components/popover";

export function BoardBar({ starred: initialStarred }: { starred: boolean }) {
  const router = useRouter();
  const board = useBoard((s) => s.board);
  const deleted = useBoard((s) => s.deleted);
  const members = useMembers();
  const online = useBoard(useShallow((s) => s.presence.map((p) => p.user_id)));
  const [starred, setStarred] = useState(initialStarred);
  const [shareOpen, setShareOpen] = useState(false);
  const me = useBoard((s) => s.me);
  const readOnly = useBoard((s) => s.readOnly);
  // online members first
  const sortedMembers = [...members].sort((a, b) => Number(online.includes(b.user_id)) - Number(online.includes(a.user_id)));

  useEffect(() => {
    if (deleted) {
      toast("This board was deleted.");
      router.replace("/boards");
    }
  }, [deleted, router]);

  // star toggled in another tab / on /boards
  useEffect(
    () =>
      subscribeTopic(`user:${me}`, {
        onMessage: (m) => {
          if (m.table === "board_stars" && (m.record ?? m.old_record)?.board_id === board.id) {
            setStarred(m.operation !== "DELETE");
          }
        },
      }),
    [me, board.id],
  );

  async function toggleStar() {
    const on = !starred;
    setStarred(on);
    const supabase = getSupabaseBrowser();
    const { error } = on
      ? await supabase.from("board_stars").insert({ board_id: board.id })
      : await supabase.from("board_stars").delete().eq("board_id", board.id);
    if (error) {
      setStarred(!on);
      toast(`Couldn't update star: ${friendlyError(error)}`, "error");
    }
  }

  if (readOnly) {
    return (
      <>
        <span className="max-w-[40vw] truncate px-2 py-1 text-base font-bold">{board.title}</span>
        <span className="rounded bg-amber-400 px-2 py-0.5 text-xs font-semibold text-amber-950" title="You're not a member of this board">
          Admin view · read-only
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          <FilterButton />
          <ActivityButton />
          <ArchiveButton />
          <div className="mx-2 hidden -space-x-1.5 md:flex">
            {members.slice(0, 6).map((m) => (
              <span key={m.user_id} title={m.profile?.full_name ?? m.profile?.email}>
                <Avatar name={m.profile?.full_name ?? m.profile?.email ?? "?"} url={m.profile?.avatar_url} size={26} />
              </span>
            ))}
            {members.length > 6 ? <span className="ml-2 text-xs">+{members.length - 6}</span> : null}
          </div>
        </div>
      </>
    );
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
          {sortedMembers.slice(0, 6).map((m) => {
            const isOnline = online.includes(m.user_id);
            return (
              <span key={m.user_id} className={`relative ${isOnline ? "" : "opacity-60"}`} title={`${m.profile?.full_name ?? m.profile?.email}${isOnline ? " · viewing now" : ""}`}>
                <Avatar name={m.profile?.full_name ?? m.profile?.email ?? "?"} url={m.profile?.avatar_url} size={26} />
                {isOnline ? (
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-green-500 ring-2 ring-white" />
                ) : null}
              </span>
            );
          })}
          {members.length > 6 ? (
            <span className="ml-2 text-xs">+{members.length - 6}</span>
          ) : null}
        </div>
        <div className="relative">
          <button
            onClick={() => setShareOpen((o) => !o)}
            aria-label="Share"
            title="Share board"
            className="mr-1 flex items-center gap-1.5 rounded bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
          >
            <ShareIcon />
            <span className="hidden sm:inline">Share</span>
          </button>
          <Popover open={shareOpen} onClose={() => setShareOpen(false)} align="right" className="w-96 max-w-[92vw]">
            <div className="mb-2 text-center text-xs font-semibold text-slate-500">Share board</div>
            <ShareLinkPanel boardId={board.id} isOwner={board.owner_id === me} />
            <Link
              href={`/boards/${board.id}/settings`}
              className="mt-3 block border-t border-slate-100 pt-2 text-xs text-trello hover:underline dark:border-slate-700"
            >
              Invite by email or manage members →
            </Link>
          </Popover>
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
