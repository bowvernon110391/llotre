"use client";

import Link from "next/link";
import { useShallow } from "zustand/react/shallow";
import { memberName, useBoard, useMembers } from "@/lib/store/board-store";
import { Avatar } from "@/components/avatar";
import { ActivityIcon, ArchiveIcon, MotionIcon, SettingsIcon, ShareIcon, StarIcon } from "@/components/icons";
import { menuHeading, menuRow, useMobileMenu } from "@/components/mobile-menu";
import { ActivityFeed, ArchivePanel, useBoardActivities } from "./board-tools";
import { ShareLinkPanel } from "./share-link-panel";
import { useMotionSwitch } from "./use-motion";
import { useToggleStar } from "./use-toggle-star";

/** Board section of the mobile drawer (desktop shows the same tools in BoardBar). */
export function BoardMenu() {
  const { view, openView, close } = useMobileMenu();
  const board = useBoard((s) => s.board);
  const me = useBoard((s) => s.me);
  const readOnly = useBoard((s) => s.readOnly);
  const online = useBoard(useShallow((s) => s.presence.map((p) => p.user_id)));
  const members = useMembers();
  const [starred, toggleStar] = useToggleStar();
  const motion = useMotionSwitch();

  if (view?.id === "activity") return <ActivityView onOpenCard={close} />;
  if (view?.id === "archive") return <ArchivePanel onOpenCard={close} />;
  if (view?.id === "share") {
    return (
      <div className="p-2">
        <ShareLinkPanel boardId={board.id} isOwner={board.owner_id === me} />
      </div>
    );
  }

  const sorted = [...members].sort((a, b) => Number(online.includes(b.user_id)) - Number(online.includes(a.user_id)));

  return (
    <div className="mt-2 border-t border-slate-200 dark:border-slate-700">
      <div className={menuHeading}>Board</div>
      {readOnly ? null : (
        <>
          <button className={menuRow} onClick={toggleStar}>
            <StarIcon filled={starred} className={starred ? "text-yellow-500" : ""} />
            {starred ? "Unstar board" : "Star board"}
          </button>
          <button className={menuRow} onClick={() => openView({ id: "share", title: "Share board" })}>
            <ShareIcon />
            Share
          </button>
        </>
      )}
      <button className={menuRow} onClick={() => openView({ id: "activity", title: "Activity" })}>
        <ActivityIcon />
        Activity
      </button>
      <button className={menuRow} onClick={() => openView({ id: "archive", title: "Archived items" })}>
        <ArchiveIcon />
        Archived items
      </button>
      {motion.available ? (
        <button className={`${menuRow} disabled:opacity-50`} disabled={motion.reduced} onClick={motion.toggle}>
          <MotionIcon playing={motion.on} />
          {motion.reduced ? "Animation off (device setting)" : motion.label}
        </button>
      ) : null}
      {readOnly ? null : (
        <Link href={`/boards/${board.id}/settings`} onClick={close} className={menuRow}>
          <SettingsIcon />
          Board settings
        </Link>
      )}

      <div className={menuHeading}>Members ({members.length})</div>
      <ul>
        {sorted.map((m) => (
          <li key={m.user_id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
            <Avatar name={memberName(m)} url={m.profile?.avatar_url} size={24} />
            <span className="min-w-0 flex-1 truncate">{memberName(m)}</span>
            {online.includes(m.user_id) ? (
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full bg-green-500" />
                Viewing
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityView({ onOpenCard }: { onOpenCard: () => void }) {
  const items = useBoardActivities(true);
  return (
    <div className="p-2">
      <ActivityFeed items={items} onOpenCard={onOpenCard} />
    </div>
  );
}
