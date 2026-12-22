"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { subscribeTopic } from "@/lib/realtime-hub";
import { openRoom } from "@/lib/store/chat-store";
import type { Notification } from "@/lib/types";
import { inlineText, parseInline } from "@/lib/inline-md";
import { headerPopover, Popover } from "@/components/popover";
import { BellIcon } from "@/components/icons";

const plainItem = (s?: string) => inlineText(parseInline(s ?? ""));

function text(n: Notification) {
  const p = n.payload as Record<string, string | undefined>;
  switch (n.type) {
    case "board_added":
      return `You were added to the board “${p.board_title ?? ""}”`;
    case "card_assigned":
      return `You were assigned to “${p.card_title ?? ""}”`;
    case "mentioned":
      return `${p.author_name ?? "Someone"} mentioned you on “${p.card_title ?? ""}”: ${p.excerpt ?? ""}`;
    case "chat_mentioned":
      return `${p.author_name ?? "Someone"} mentioned you in the “${p.board_title ?? ""}” chat: ${p.excerpt ?? ""}`;
    case "comment_added":
      return `New comment on “${p.card_title ?? ""}”: ${p.excerpt ?? ""}`;
    case "due_soon":
      return `“${p.card_title ?? ""}” is due soon`;
    case "item_assigned":
      return `You were assigned “${plainItem(p.item_text)}” on “${p.card_title ?? ""}”`;
    case "item_due_soon":
      return `“${plainItem(p.item_text)}” on “${p.card_title ?? ""}” is due soon`;
    default:
      return n.type.replace(/_/g, " ");
  }
}

function href(n: Notification) {
  const p = n.payload as Record<string, string | undefined>;
  if (!p.board_id) return "/boards";
  return p.card_id ? `/boards/${p.board_id}?card=${p.card_id}` : `/boards/${p.board_id}`;
}

export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  /** Unread when the panel was opened: opening marks them read, but they stay highlighted. */
  const [fresh, setFresh] = useState<string[]>([]);
  const unread = items.filter((n) => !n.read_at).length;

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getSupabaseBrowser()
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(30)
        .then(({ data }: { data: unknown }) => {
          // no data = the request failed (offline, expired session): keep what we have
          if (!cancelled && data) setItems(data as Notification[]);
        });
    void load();

    // Live updates on the private user:{id} channel (shared with /boards and the star button).
    let joinedOnce = false;
    const unsubscribe = subscribeTopic(`user:${userId}`, {
      onMessage: (m) => {
        if (m.table !== "notifications") return;
        const rec = m.record as Notification | null | undefined;
        const old = m.old_record as Notification | null | undefined;
        setItems((xs) => {
          if (m.operation === "DELETE") return xs.filter((n) => n.id !== old?.id);
          if (!rec) return xs;
          const rest = xs.filter((n) => n.id !== rec.id);
          return [rec, ...rest].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 30);
        });
      },
      onJoined: () => {
        if (joinedOnce) void load(); // reconnect: refetch
        joinedOnce = true;
      },
    });
    const t = setInterval(load, 5 * 60_000); // safety net

    return () => {
      cancelled = true;
      clearInterval(t);
      unsubscribe();
    };
  }, [userId]);

  async function openPanel() {
    if (!open) setFresh(items.filter((n) => !n.read_at).map((n) => n.id));
    setOpen(!open);
    if (!unread) return;
    const now = new Date().toISOString();
    setItems((xs) => xs.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    await getSupabaseBrowser().from("notifications").update({ read_at: now }).eq("user_id", userId).is("read_at", null);
  }

  return (
    <div className="md:relative">
      <button aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`} onClick={openPanel} className="relative rounded p-1.5 hover:bg-white/20">
        <BellIcon className="h-5 w-5" />
        {unread ? (
          <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align="right" className={`w-80 max-w-[90vw] max-h-[70vh] overflow-y-auto ${headerPopover}`}>
        <div className="mb-2 text-center text-xs font-semibold text-slate-500">Notifications</div>
        {items.length === 0 ? (
          <div className="p-4 text-center text-sm text-slate-500">You&apos;re all caught up.</div>
        ) : (
          <ul className="space-y-1">
            {items.map((n) => {
              const isNew = !n.read_at || fresh.includes(n.id);
              return (
              <li key={n.id}>
                <Link
                  href={href(n)}
                  onClick={(e) => {
                    setOpen(false);
                    if (n.type !== "chat_mentioned") return;
                    e.preventDefault(); // the chat opens on any page
                    const p = n.payload as { board_id: string; message_id: string; seq: number };
                    openRoom(p.board_id, { id: p.message_id, seq: p.seq });
                  }}
                  className={`block rounded px-2 py-1.5 text-sm ${
                    isNew ? "bg-trello/10 hover:bg-trello/20 dark:bg-trello/25 dark:hover:bg-trello/35" : "hover:bg-slate-100 dark:hover:bg-slate-700"
                  }`}
                >
                  <div className={`line-clamp-2 ${isNew ? "font-medium" : ""}`}>{text(n)}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {isNew ? <span className="font-semibold text-trello dark:text-sky-300">New · </span> : null}
                    {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                  </div>
                </Link>
              </li>
              );
            })}
          </ul>
        )}
      </Popover>
    </div>
  );
}
