"use client";

import { create } from "zustand";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errors";
import type { RtMessage } from "@/lib/realtime-hub";

export type ChatFile = {
  id: string;
  filename: string;
  mime: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
};
export type ChatReply = { id: string; seq: number; author_name: string; excerpt: string };
export type ChatMessage = {
  id: string;
  seq: number;
  /** Bumped on every change; the highest one wins. */
  rev: number;
  board_id: string;
  author_id: string | null;
  author_name: string;
  author_avatar: string | null;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  reply: ChatReply | null;
  reactions: { emoji: string; users: { id: string; name: string }[] }[];
  files: ChatFile[];
};
export type PendingMessage = {
  id: string;
  body: string;
  reply: ChatReply | null;
  files: ChatFile[];
  created_at: string;
  error: string | null;
};
export type ChatPerson = { id: string; name: string; email: string; avatar_url: string | null };
export type ChatRoomInfo = {
  board_id: string;
  title: string;
  background: string;
  /** Days until messages are deleted; null = kept. */
  retention: number | null;
  can_write: boolean;
  is_owner: boolean;
  last_read_seq: number;
  notice_retention: number | null;
  members: ChatPerson[];
};
export type RoomSummary = {
  board_id: string;
  title: string;
  background: string;
  unread: number;
  mentioned: boolean;
  last: { seq: number; author_id: string | null; author_name: string; excerpt: string; created_at: string } | null;
};
export type DraftFile = { key: string; name: string; preview: string | null; file: ChatFile | null; error: string | null };
export type Draft = {
  text: string;
  picked: { name: string; userId: string }[];
  reply: ChatReply | null;
  files: DraftFile[];
};
export const EMPTY_DRAFT: Draft = { text: "", picked: [], reply: null, files: [] };

export type RoomState = {
  info: ChatRoomInfo | null;
  messages: ChatMessage[];
  pending: PendingMessage[];
  loaded: boolean;
  /** Details, messages and divider are all in place: ready to draw. */
  entered: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
  error: string | null;
  /** "New" line goes after this seq (set when the room is opened with unread messages). */
  divider: number | null;
};
const EMPTY_ROOM: RoomState = {
  info: null,
  messages: [],
  pending: [],
  loaded: false,
  entered: false,
  hasMore: false,
  loadingOlder: false,
  error: null,
  divider: null,
};

export type ChatMe = { id: string; name: string; avatar_url: string | null };

type ChatState = {
  me: ChatMe | null;
  open: boolean;
  /** Room on screen; null = room list. */
  boardId: string | null;
  /** Message to scroll to and flash. */
  jump: { id: string; seq: number } | null;
  rooms: RoomSummary[] | null;
  room: Record<string, RoomState>;
  drafts: Record<string, Draft>;
  /** A card/list is being dragged on the board: the dock gets out of the way. */
  dragging: boolean;
};

const initial: ChatState = {
  me: null,
  open: false,
  boardId: null,
  jump: null,
  rooms: null,
  room: {},
  drafts: {},
  dragging: false,
};

/** Browser-only state (never written during SSR); lives above pages so it survives navigation. */
export const useChat = create<ChatState>()(() => initial);

const get = useChat.getState;
const set = useChat.setState;

export function setChatUser(me: ChatMe) {
  const cur = get().me;
  if (cur?.id === me.id && cur.name === me.name && cur.avatar_url === me.avatar_url) return;
  set(cur && cur.id !== me.id ? { ...initial, me } : { me });
}

export const openRoom = (boardId: string, jump: ChatState["jump"] = null) => set({ open: true, boardId, jump });
export const showRooms = () => set({ open: true, boardId: null, jump: null });
export const closeChat = () => set({ open: false, jump: null });

export function patchDraft(boardId: string, patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) {
  set((s) => {
    const d = s.drafts[boardId] ?? EMPTY_DRAFT;
    return { drafts: { ...s.drafts, [boardId]: { ...d, ...(typeof patch === "function" ? patch(d) : patch) } } };
  });
}

function patchRoom(boardId: string, patch: (r: RoomState) => Partial<RoomState>) {
  set((s) => {
    const r = s.room[boardId] ?? EMPTY_ROOM;
    return { room: { ...s.room, [boardId]: { ...r, ...patch(r) } } };
  });
}

/** Database messages from chat_* functions are written for users; others go through friendlyError. */
function chatError(e: { message?: string; code?: string } | null): string {
  if (e?.message && !/permission denied|violates/i.test(e.message) && ["22001", "22023", "42501", "54000"].includes(e.code ?? "")) {
    return e.message;
  }
  return friendlyError(e);
}

type RpcResult<T> = { data: T | null; error: { message: string; code?: string } | null };
async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<RpcResult<T>> {
  try {
    return (await getSupabaseBrowser().rpc(fn, args)) as RpcResult<T>;
  } catch (e) {
    return { data: null, error: { message: e instanceof Error ? e.message : "Network error" } };
  }
}

// ---------------------------------------------------------------------------
// Merging
// ---------------------------------------------------------------------------
function merge(...lists: ChatMessage[][]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of lists.flat()) {
    const old = byId.get(m.id);
    if (!old || m.rev >= old.rev) byId.set(m.id, m);
  }
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
}

function upsert(boardId: string, m: ChatMessage) {
  patchRoom(boardId, (r) => {
    // a change to an older message that isn't loaded: leave it for when that page loads
    const oldest = r.messages[0]?.seq;
    const known = r.messages.some((x) => x.id === m.id);
    if (!known && r.loaded && r.hasMore && oldest !== undefined && m.seq < oldest) return {};
    return { messages: merge(r.messages, [m]), pending: r.pending.filter((p) => p.id !== m.id) };
  });
}

/** Message on the chat:{board} channel. */
export function onChatEvent(boardId: string, m: RtMessage) {
  if (m.table === "chat_room") return void loadInfo(boardId);
  if (m.table !== "chat_messages") return;
  if (m.operation === "DELETE") {
    const upto = Number(m.old_record?.upto ?? 0);
    patchRoom(boardId, (r) => ({
      messages: r.messages
        .filter((x) => x.seq > upto)
        .map((x) => (x.reply && x.reply.seq <= upto ? { ...x, reply: null } : x)),
      hasMore: false, // everything older is gone too
    }));
  } else if (m.record) upsert(boardId, m.record as unknown as ChatMessage);
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------
let roomsRun = 0;
export async function loadRooms() {
  const me = get().me?.id;
  const run = ++roomsRun;
  const { data } = await rpc<RoomSummary[]>("chat_rooms");
  if (data && run === roomsRun && get().me?.id === me) set({ rooms: data });
}

async function loadInfo(boardId: string) {
  const { data, error } = await rpc<ChatRoomInfo>("chat_room", { p_board: boardId });
  if (error) return error.message;
  if (!data) {
    leaveRoom(boardId, "You no longer have access to this chat.");
    return null;
  }
  patchRoom(boardId, () => ({ info: data }));
  return data;
}

/** Forget a room (removed from the board, board deleted). */
export function leaveRoom(boardId: string, message?: string) {
  const s = get();
  const { [boardId]: _room, ...room } = s.room;
  const { [boardId]: _draft, ...drafts } = s.drafts;
  void _room;
  void _draft;
  const showing = s.open && s.boardId === boardId;
  set({ room, drafts, ...(s.boardId === boardId ? { boardId: null, jump: null } : {}) });
  if (showing && message) toast(message);
}

type History = { messages: ChatMessage[]; has_more: boolean };

/**
 * (Re)load everything from the oldest message we hold (or `from`) up to now. The answer is one
 * unbroken run, so this also closes gaps and picks up edits/deletes missed while offline.
 */
async function refetch(boardId: string, from?: number): Promise<boolean> {
  const cur = get().room[boardId];
  const start = from ?? (cur?.loaded ? cur.messages[0]?.seq : undefined);
  const { data, error } = await rpc<History>("chat_history", {
    p_board: boardId,
    p_from: start ?? null,
    p_limit: start === undefined ? 50 : 500,
  });
  if (!data) {
    patchRoom(boardId, () => ({ error: chatError(error) }));
    return false;
  }
  const held = new Set(cur?.messages.map((m) => m.id));
  const returned = new Set(data.messages.map((m) => m.id));
  patchRoom(boardId, (r) => {
    // messages held before the request but missing from the answer were deleted (chat cleared /
    // expired); ones that arrived live during the request are kept
    const messages = merge(data.messages, r.messages.filter((m) => returned.has(m.id) || !held.has(m.id)));
    const ids = new Set(messages.map((m) => m.id));
    return { messages, hasMore: data.has_more, loaded: true, error: null, pending: r.pending.filter((p) => !ids.has(p.id)) };
  });
  return true;
}

/** Room opened: details + messages, and where the "New" line goes. */
let enterRun = 0;
export async function enterRoom(boardId: string) {
  const run = ++enterRun;
  patchRoom(boardId, () => ({ entered: false, error: null }));
  const [info, ok] = await Promise.all([loadInfo(boardId), refetch(boardId)]);
  if (run !== enterRun) return;
  if (typeof info === "string") return patchRoom(boardId, () => ({ error: friendlyError({ message: info }) }));
  if (!info || !ok) return;
  const me = get().me?.id;
  patchRoom(boardId, (r) => ({
    entered: true,
    divider:
      info.can_write && r.messages.some((m) => m.seq > info.last_read_seq && m.author_id !== me && !m.deleted_at)
        ? info.last_read_seq
        : null,
  }));
}

/** After a reconnect. */
export function resyncRoom(boardId: string) {
  void loadInfo(boardId);
  void refetch(boardId);
}

export async function loadOlder(boardId: string) {
  const r = get().room[boardId];
  if (!r?.loaded || !r.hasMore || r.loadingOlder || !r.messages.length) return;
  patchRoom(boardId, () => ({ loadingOlder: true }));
  const { data } = await rpc<History>("chat_history", { p_board: boardId, p_before: r.messages[0].seq });
  patchRoom(boardId, (x) => ({
    loadingOlder: false,
    ...(data ? { messages: merge(data.messages, x.messages), hasMore: data.has_more } : {}),
  }));
}

/** Make sure a message is loaded so the list can scroll to it. */
export async function jumpTo(boardId: string, target: { id: string; seq: number }) {
  const has = () => !!get().room[boardId]?.messages.some((m) => m.id === target.id);
  if (!has()) await refetch(boardId, Math.max(1, target.seq - 10));
  if (has()) set({ jump: { ...target } });
  else {
    set({ jump: null });
    toast("That message is no longer available, or is too far back to jump to.");
  }
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------
const queue = new Map<string, Promise<void>>(); // per room, so quick messages keep their order

function deliver(boardId: string, p: PendingMessage) {
  const run = async () => {
    const { data, error } = await rpc<ChatMessage>("chat_send", {
      p_id: p.id,
      p_board: boardId,
      p_body: p.body,
      p_reply_to: p.reply?.id ?? null,
      p_files: p.files.map((f) => f.id),
    });
    if (data) upsert(boardId, data);
    else {
      patchRoom(boardId, (r) => ({
        pending: r.pending.map((x) => (x.id === p.id ? { ...x, error: chatError(error) } : x)),
      }));
    }
  };
  queue.set(boardId, (queue.get(boardId) ?? Promise.resolve()).then(run));
}

export function sendMessage(boardId: string, m: Pick<PendingMessage, "body" | "reply" | "files">) {
  const p: PendingMessage = { ...m, id: crypto.randomUUID(), created_at: new Date().toISOString(), error: null };
  patchRoom(boardId, (r) => ({ pending: [...r.pending, p], divider: null }));
  deliver(boardId, p);
}

export function retryMessage(boardId: string, p: PendingMessage) {
  patchRoom(boardId, (r) => ({ pending: r.pending.map((x) => (x.id === p.id ? { ...x, error: null } : x)) }));
  deliver(boardId, p);
}

export function discardMessage(boardId: string, id: string) {
  patchRoom(boardId, (r) => ({ pending: r.pending.filter((p) => p.id !== id) }));
}

async function change(boardId: string, fn: string, args: Record<string, unknown>) {
  const { data, error } = await rpc<ChatMessage>(fn, args);
  if (data) upsert(boardId, data);
  else toast(chatError(error), "error");
  return !!data;
}

export const editMessage = (m: ChatMessage, body: string) => change(m.board_id, "chat_edit", { p_id: m.id, p_body: body });
export const deleteMessage = (m: ChatMessage) => change(m.board_id, "chat_delete", { p_id: m.id });
export const reactTo = (m: ChatMessage, emoji: string, on: boolean) =>
  change(m.board_id, "chat_react", { p_id: m.id, p_emoji: emoji, p_on: on });

export function markRead(boardId: string, seq: number) {
  const info = get().room[boardId]?.info;
  if (!info?.can_write || info.last_read_seq >= seq) return;
  patchRoom(boardId, (r) => (r.info ? { info: { ...r.info, last_read_seq: seq } } : {}));
  set((s) => ({
    rooms: s.rooms?.map((r) => (r.board_id === boardId ? { ...r, unread: 0, mentioned: false } : r)) ?? null,
  }));
  void rpc("chat_mark_read", { p_board: boardId, p_seq: seq });
}

export function dismissNotice(boardId: string) {
  patchRoom(boardId, (r) => (r.info ? { info: { ...r.info, notice_retention: r.info.retention ?? 0 } } : {}));
  void rpc("chat_notice_seen", { p_board: boardId });
}

// ---------------------------------------------------------------------------
// Draft files (uploaded as soon as they are picked)
// ---------------------------------------------------------------------------
export const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;

export function addFiles(boardId: string, files: File[]) {
  const room = MAX_FILES - (get().drafts[boardId]?.files.length ?? 0);
  if (files.length > room) toast(`Up to ${MAX_FILES} files per message`, "error");
  for (const file of files.slice(0, Math.max(0, room))) {
    const key = crypto.randomUUID();
    const tooBig = file.size > MAX_BYTES;
    const draft: DraftFile = {
      key,
      name: file.name,
      preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      file: null,
      error: tooBig ? "Too large (max 10 MB)" : null,
    };
    patchDraft(boardId, (d) => ({ files: [...d.files, draft] }));
    if (!tooBig) void upload(boardId, key, file);
  }
}

async function upload(boardId: string, key: string, file: File) {
  const form = new FormData();
  form.set("board_id", boardId);
  form.set("file", file);
  let done: ChatFile | null = null;
  let error = "Upload failed";
  try {
    const res = await fetch("/api/chat/files", { method: "POST", body: form });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.id) done = json as ChatFile;
    else error = json?.error ?? error;
  } catch {
    error = "Network error";
  }
  if (done && !get().drafts[boardId]?.files.some((f) => f.key === key)) {
    void fetch(`/api/chat/files/${done.id}`, { method: "DELETE" }).catch(() => {}); // removed while uploading
    return;
  }
  patchDraft(boardId, (d) => ({
    files: d.files.map((f) => (f.key === key ? { ...f, file: done, error: done ? null : error } : f)),
  }));
}

export function removeFile(boardId: string, f: DraftFile) {
  if (f.preview) URL.revokeObjectURL(f.preview);
  patchDraft(boardId, (d) => ({ files: d.files.filter((x) => x.key !== f.key) }));
  if (f.file) void fetch(`/api/chat/files/${f.file.id}`, { method: "DELETE" }).catch(() => {});
}

/** After sending: the files now belong to the message. */
export function clearDraft(boardId: string) {
  for (const f of get().drafts[boardId]?.files ?? []) if (f.preview) URL.revokeObjectURL(f.preview);
  patchDraft(boardId, EMPTY_DRAFT);
}

export const fileUrl = (id: string) => `/api/chat/files/${id}`;

export function retentionText(days: number | null) {
  if (!days) return "kept until the board owner clears them";
  return `deleted after ${days === 365 ? "1 year" : days === 90 ? "3 months" : `${days} days`}`;
}
