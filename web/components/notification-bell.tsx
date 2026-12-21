"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { Notification } from "@/lib/types";
import { Popover } from "@/components/popover";
import { BellIcon } from "@/components/icons";

function text(n: Notification) {
  const p = n.payload as Record<string, string | undefined>;
  switch (n.type) {
    case "board_added":
      return `You were added to the board “${p.board_title ?? ""}”`;
    case "card_assigned":
      return `You were assigned to “${p.card_title ?? ""}”`;
    case "comment_added":
      return `New comment on “${p.card_title ?? ""}”: ${p.excerpt ?? ""}`;
    case "due_soon":
      return `“${p.card_title ?? ""}” is due soon`;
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
        .then(({ data }: { data: unknown }) => !cancelled && setItems((data ?? []) as Notification[]));
    void load();
    const t = setInterval(load, 60_000); // Phase 3 replaces this with the user:{id} realtime channel
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [userId]);

  async function openPanel() {
    setOpen((o) => !o);
    if (!unread) return;
    const now = new Date().toISOString();
    setItems((xs) => xs.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    await getSupabaseBrowser().from("notifications").update({ read_at: now }).eq("user_id", userId).is("read_at", null);
  }

  return (
    <div className="relative">
      <button aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`} onClick={openPanel} className="relative rounded p-1.5 hover:bg-white/20">
        <BellIcon className="h-5 w-5" />
        {unread ? (
          <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align="right" className="w-80 max-w-[90vw] max-h-[70vh] overflow-y-auto">
        <div className="mb-2 text-center text-xs font-semibold text-slate-500">Notifications</div>
        {items.length === 0 ? (
          <div className="p-4 text-center text-sm text-slate-500">You&apos;re all caught up.</div>
        ) : (
          <ul className="space-y-1">
            {items.map((n) => (
              <li key={n.id}>
                <Link
                  href={href(n)}
                  onClick={() => setOpen(false)}
                  className="block rounded px-2 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <div className="line-clamp-2">{text(n)}</div>
                  <div className="text-xs text-slate-500">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Popover>
    </div>
  );
}
