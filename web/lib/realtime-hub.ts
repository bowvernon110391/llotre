"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowser } from "@/lib/supabase/client";

/** Row-change message (DB triggers: realtime.broadcast_changes or app_private.rt_send). */
export type RtMessage = {
  table: string;
  operation: "INSERT" | "UPDATE" | "DELETE";
  record?: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
};

export type TopicListener = {
  onMessage?: (m: RtMessage) => void;
  /** Called on every (re)join, and right away if the channel is already joined. */
  onJoined?: (ch: RealtimeChannel) => void;
  onPresenceSync?: (ch: RealtimeChannel) => void;
};

type Entry = {
  listeners: Set<TopicListener>;
  channel: RealtimeChannel | null;
  joined: boolean;
  removeTimer: ReturnType<typeof setTimeout> | null;
};

/**
 * One shared private channel per topic. supabase-js returns the SAME channel object for a
 * topic that is already open, and callbacks can't be added after subscribe(), so every
 * component that needs `user:{id}` or `board:{id}` must go through here.
 *
 * `chat:*` uses presence for "is typing". `board:*` channels always have presence enabled (whoever opens the channel first), so the
 * board page can track even if e.g. the settings page created the channel. The presence key
 * is per tab; consumers group metas by their own `user_id` field.
 */
const entries = new Map<string, Entry>();
const TAB_KEY = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());
let closing: Promise<unknown> = Promise.resolve();
const REMOVE_DELAY_MS = 2000; // keep the socket channel across quick navigations

export function subscribeTopic(topic: string, listener: TopicListener): () => void {
  let e = entries.get(topic);
  if (!e) {
    e = { listeners: new Set(), channel: null, joined: false, removeTimer: null };
    entries.set(topic, e);
    void open(topic, e);
  }
  if (e.removeTimer) {
    clearTimeout(e.removeTimer);
    e.removeTimer = null;
  }
  e.listeners.add(listener);
  if (e.joined && e.channel) {
    const ch = e.channel;
    queueMicrotask(() => {
      listener.onJoined?.(ch);
      listener.onPresenceSync?.(ch);
    });
  }

  return () => {
    const cur = entries.get(topic);
    if (!cur) return;
    cur.listeners.delete(listener);
    if (cur.listeners.size || cur.removeTimer) return;
    cur.removeTimer = setTimeout(() => {
      if (cur.listeners.size) return;
      entries.delete(topic);
      const ch = cur.channel;
      cur.channel = null;
      if (ch) closing = closing.then(() => getSupabaseBrowser().removeChannel(ch)).catch(() => undefined);
    }, REMOVE_DELAY_MS);
  };
}

async function open(topic: string, e: Entry) {
  const supabase = getSupabaseBrowser();
  await closing; // an old channel for this topic may still be leaving
  await supabase.realtime.setAuth(); // private channels authorize with the user's JWT
  if (entries.get(topic) !== e) return; // dropped meanwhile

  const ch: RealtimeChannel = supabase
    .channel(topic, { config: { private: true, presence: { key: TAB_KEY, enabled: /^(board|chat):/.test(topic) } } })
    .on("broadcast", { event: "*" }, ({ payload }: { payload: unknown }) => {
      for (const l of e.listeners) l.onMessage?.(payload as RtMessage);
    })
    .on("presence", { event: "sync" }, () => {
      for (const l of e.listeners) l.onPresenceSync?.(ch);
    })
    .subscribe((status: string, err?: Error) => {
      if (status === "SUBSCRIBED") {
        e.joined = true;
        for (const l of e.listeners) l.onJoined?.(ch);
      } else {
        e.joined = false;
        if (status === "CHANNEL_ERROR" && err) console.warn("realtime channel error", topic, err.message);
      }
    });
  e.channel = ch;
}
