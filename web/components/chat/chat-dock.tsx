"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { format, isToday } from "date-fns";
import { subscribeTopic } from "@/lib/realtime-hub";
import { BACKGROUNDS } from "@/lib/backgrounds";
import {
  closeChat,
  leaveRoom,
  loadRooms,
  openRoom,
  retentionText,
  setChatUser,
  showRooms,
  useChat,
  type ChatMe,
} from "@/lib/store/chat-store";
import { BackIcon, CommentIcon, XIcon } from "@/components/icons";
import { ChatRoom } from "./chat-room";

/** Rendered by AppHeader (it has the profile): tells the dock who is signed in. */
export function ChatUser({ id, name, avatar_url }: ChatMe) {
  useEffect(() => setChatUser({ id, name, avatar_url }), [id, name, avatar_url]);
  return null;
}

/** Floating chat, mounted once in the root layout so the open room and drafts survive navigation. */
export function ChatDock() {
  const pathname = usePathname();
  const cardOpen = !!useSearchParams().get("card");
  const me = useChat((s) => s.me?.id);
  if (!me || !/^\/(boards|admin)(\/|$)/.test(pathname)) return null;
  const board = /^\/boards\/([0-9a-f-]{36})(\/|$)/.exec(pathname)?.[1] ?? null;
  return <Dock key={me} me={me} board={board} cardOpen={cardOpen} />;
}

function Dock({ me, board, cardOpen }: { me: string; board: string | null; cardOpen: boolean }) {
  const open = useChat((s) => s.open);
  const dragging = useChat((s) => s.dragging);
  const unread = useChat((s) => s.rooms?.reduce((n, r) => n + r.unread, 0) ?? 0);

  useEffect(() => {
    void loadRooms();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void loadRooms(), 150);
    };
    let joined = false;
    const unsubscribe = subscribeTopic(`user:${me}`, {
      onMessage: (m) => {
        if (!["chat_rooms", "board_members", "boards"].includes(m.table)) return;
        if (m.table === "board_members" && m.operation === "DELETE" && m.old_record?.board_id) {
          leaveRoom(String(m.old_record.board_id), "You no longer have access to this chat.");
        }
        soon();
      },
      onJoined: () => {
        if (joined) soon(); // reconnected
        joined = true;
      },
    });
    const poll = setInterval(() => void loadRooms(), 5 * 60_000); // safety net, like the bell
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      unsubscribe();
    };
  }, [me]);

  if (open) return <Panel />;
  if (cardOpen) return null;
  return (
    <button
      type="button"
      aria-label={`Chat${unread ? ` (${unread} unread)` : ""}`}
      onClick={() => (board ? openRoom(board) : showRooms())}
      className={`fixed bottom-4 right-4 z-30 grid h-12 w-12 place-items-center rounded-full bg-trello text-white shadow-lg ring-1 ring-white/40 transition hover:bg-trello-dark max-sm:h-11 max-sm:w-11 ${
        dragging ? "pointer-events-none opacity-0" : ""
      }`}
    >
      <CommentIcon className="h-5 w-5" />
      {unread ? (
        <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-5 text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </button>
  );
}

/** On phones the panel follows the visual viewport, so the on-screen keyboard never covers the text box. */
function useKeyboardViewport() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement.style;
    const apply = () => {
      root.setProperty("--chat-h", `${vv.height}px`);
      root.setProperty("--chat-top", `${vv.offsetTop}px`);
    };
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return () => {
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
      root.removeProperty("--chat-h");
      root.removeProperty("--chat-top");
    };
  }, []);
}

function Panel() {
  const boardId = useChat((s) => s.boardId);
  const info = useChat((s) => (s.boardId ? s.room[s.boardId]?.info : null));
  const listed = useChat((s) => s.rooms?.find((r) => r.board_id === s.boardId)?.title);
  useKeyboardViewport();

  return (
    <section
      aria-label="Chat"
      className="chat-panel fixed z-30 flex flex-col overflow-hidden bg-white text-slate-900 shadow-2xl max-sm:inset-x-0 max-sm:top-[var(--chat-top,0px)] max-sm:h-[var(--chat-h,100dvh)] sm:bottom-4 sm:right-4 sm:h-[32.5rem] sm:max-h-[calc(100dvh-5rem)] sm:w-[23rem] sm:rounded-xl sm:border sm:border-slate-200 dark:bg-slate-900 dark:text-slate-100 sm:dark:border-slate-700"
    >
      <header className="flex h-12 shrink-0 items-center gap-1 bg-trello-dark px-2 text-white">
        {boardId ? (
          <button type="button" aria-label="All chats" title="All chats" onClick={showRooms} className="rounded p-1.5 hover:bg-white/20">
            <BackIcon className="h-5 w-5" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1 px-1">
          <h2 className="truncate text-sm font-semibold">{boardId ? (info?.title ?? listed ?? "Chat") : "Chats"}</h2>
          {boardId && info ? (
            <p className="truncate text-[11px] leading-tight text-white/80">Messages {retentionText(info.retention)}</p>
          ) : null}
        </div>
        <button type="button" aria-label="Close chat" title="Close chat" onClick={closeChat} className="rounded p-1.5 hover:bg-white/20">
          <XIcon className="h-5 w-5" />
        </button>
      </header>
      {boardId ? <ChatRoom key={boardId} boardId={boardId} onClose={closeChat} /> : <RoomList />}
    </section>
  );
}

function RoomList() {
  const rooms = useChat((s) => s.rooms);
  const me = useChat((s) => s.me?.id);
  if (!rooms?.length) {
    return (
      <p className="grid flex-1 place-items-center p-6 text-center text-sm text-slate-500">
        {rooms ? "Every board has its own chat. Create or join a board to start." : "Loading chats…"}
      </p>
    );
  }
  return (
    <ul className="flex-1 overflow-y-auto overscroll-contain p-1">
      {rooms.map((r) => (
        <li key={r.board_id}>
          <button
            type="button"
            onClick={() => openRoom(r.board_id)}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span
              className="h-9 w-9 shrink-0 rounded-md"
              style={{ background: (BACKGROUNDS as Record<string, { css: string } | undefined>)[r.background]?.css ?? "#0079bf" }}
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className={`min-w-0 flex-1 truncate text-sm ${r.unread ? "font-bold" : "font-medium"}`}>{r.title}</span>
                {r.last ? (
                  <span className="shrink-0 text-[11px] text-slate-500">
                    {format(new Date(r.last.created_at), isToday(new Date(r.last.created_at)) ? "HH:mm" : "d MMM")}
                  </span>
                ) : null}
              </span>
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-xs text-slate-500">
                  {r.last ? `${r.last.author_id === me ? "You" : r.last.author_name}: ${r.last.excerpt}` : "No messages yet"}
                </span>
                {r.unread ? (
                  <span className="shrink-0 rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-4 text-white">
                    {r.mentioned ? "@ " : ""}
                    {r.unread > 99 ? "99+" : r.unread}
                  </span>
                ) : null}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
