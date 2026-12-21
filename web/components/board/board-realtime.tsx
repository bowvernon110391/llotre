"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { rowKey, useBoard, useBoardApi, type PresenceUser } from "@/lib/store/board-store";
import { holdIfPending, setPendingFlush } from "@/lib/pending";
import { loadBoardSnapshot } from "@/lib/board-snapshot";
import { toast } from "@/lib/toast";
import type { BoardMember, Patch } from "@/lib/types";

type Me = { id: string; name: string; avatar_url: string | null };
type BroadcastPayload = {
  table: string;
  operation: Patch["operation"];
  record?: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
};

/**
 * Subscribes to the private `board:{id}` channel:
 *  - DB-trigger broadcasts (realtime.broadcast_changes) -> applyPatch (with echo hold)
 *  - presence: who is on the board and which card they have open
 *  - after a reconnect or when the hidden (Activity) route is shown again, refetches the snapshot
 */
export function BoardRealtime({ profile }: { profile: Me }) {
  const router = useRouter();
  const store = useBoardApi();
  const boardState = store.getState;
  const boardId = useBoard((s) => s.board.id);
  const cardId = useSearchParams().get("card");
  const channelRef = useRef<RealtimeChannel | null>(null);
  const cardRef = useRef<string | null>(cardId);
  // Survives Activity hide/show (cacheComponents keeps the route mounted but tears down
  // effects while hidden, e.g. on /settings), so a rejoin after that also resyncs.
  const joinedBefore = useRef(false);
  const removed = useBoard((s) => s.removed);
  // admin peeking at someone else's board: listen only, never announce presence
  const readOnly = useBoard((s) => s.readOnly);

  useEffect(() => {
    if (removed) {
      toast("You no longer have access to this board.");
      router.replace("/boards");
    }
  }, [removed, router]);

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    const apply = (p: Patch) => boardState().applyPatch(p);
    setPendingFlush(apply);
    let disposed = false;

    async function onRow(payload: BroadcastPayload) {
      const p: Patch = {
        table: payload.table,
        operation: payload.operation,
        record: payload.record ?? null,
        old_record: payload.old_record ?? null,
      };
      const s = boardState();

      if (p.table === "board_members") {
        const row = (p.record ?? p.old_record) as Partial<BoardMember> | null;
        if (p.operation === "DELETE" && row?.user_id === s.me) {
          s.markRemoved();
          return;
        }
        if (p.operation === "INSERT" && p.record) {
          // broadcast rows carry no joined profile: fetch it so names/avatars render
          const { data } = await supabase
            .from("profiles")
            .select("id, email, full_name, avatar_url")
            .eq("id", p.record.user_id as string)
            .maybeSingle();
          s.applyPatch({ ...p, record: { ...p.record, profile: data ?? undefined } });
          return;
        }
      }
      if (holdIfPending(rowKey(p.table, p.record ?? p.old_record), p)) return;
      s.applyPatch(p);
    }

    async function resync() {
      const snap = await loadBoardSnapshot(supabase, boardId);
      if (disposed) return;
      if (!snap) {
        boardState().applyPatch({ table: "boards", operation: "DELETE", old_record: { id: boardId } });
        return;
      }
      boardState().replaceSnapshot(snap);
    }

    function syncPresence(ch: RealtimeChannel) {
      const state = ch.presenceState<PresenceUser>();
      const users = new Map<string, PresenceUser>();
      for (const metas of Object.values(state)) {
        for (const m of metas) {
          const prev = users.get(m.user_id);
          // a user may have several tabs; prefer the meta that has a card open
          if (!prev || (!prev.card_id && m.card_id)) users.set(m.user_id, m);
        }
      }
      boardState().setPresence([...users.values()]);
    }

    let channel: RealtimeChannel | null = null;
    void (async () => {
      await supabase.realtime.setAuth(); // private channels authorize with the user's JWT
      if (disposed) return;
      channel = supabase
        .channel(`board:${boardId}`, { config: { private: true, presence: { key: profile.id, enabled: !readOnly } } })
        .on("broadcast", { event: "*" }, ({ payload }: { payload: unknown }) => void onRow(payload as BroadcastPayload))
        .on("presence", { event: "sync" }, () => channel && syncPresence(channel))
        .subscribe(async (status: string, err?: Error) => {
          if (status === "SUBSCRIBED") {
            if (!readOnly) await channel?.track({
              user_id: profile.id,
              name: profile.name,
              avatar_url: profile.avatar_url,
              card_id: cardRef.current,
            } satisfies PresenceUser);
            // reconnect, or route shown again after being hidden: close the gap
            if (joinedBefore.current) await resync();
            joinedBefore.current = true;
          } else if (status === "CHANNEL_ERROR" && err) {
            console.warn("realtime channel error", err.message);
          }
        });
      channelRef.current = channel;
    })();

    return () => {
      disposed = true;
      setPendingFlush(null);
      channelRef.current = null;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [boardId, boardState, readOnly, profile.id, profile.name, profile.avatar_url]);

  // Presence: advertise which card is open.
  useEffect(() => {
    cardRef.current = cardId;
    const ch = channelRef.current;
    if (ch && ch.state === "joined" && !readOnly) {
      void ch.track({ user_id: profile.id, name: profile.name, avatar_url: profile.avatar_url, card_id: cardId } satisfies PresenceUser);
    }
  }, [cardId, readOnly, profile.id, profile.name, profile.avatar_url]);

  return null;
}
