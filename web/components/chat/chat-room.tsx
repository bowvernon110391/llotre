"use client";

/* eslint-disable @next/next/no-img-element -- local previews */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { format, isToday, isYesterday } from "date-fns";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { subscribeTopic } from "@/lib/realtime-hub";
import { plainBody, toMarkup } from "@/lib/mentions";
import {
  EMPTY_DRAFT,
  addFiles,
  clearDraft,
  dismissNotice,
  enterRoom,
  fileUrl,
  jumpTo,
  loadOlder,
  markRead,
  onChatEvent,
  patchDraft,
  reactTo,
  removeFile,
  resyncRoom,
  retentionText,
  sendMessage,
  useChat,
  type ChatFile,
  type ChatMessage,
  type ChatRoomInfo,
  type RoomState,
} from "@/lib/store/chat-store";
import { ImageLightbox } from "@/components/image-lightbox";
import { PaperclipIcon, SendIcon, SmileIcon, XIcon } from "@/components/icons";
import { ChatInput, touchKeyboard } from "./chat-input";
import { EmojiPicker } from "./emoji-picker";
import { MessageRow, PendingRow } from "./chat-message";

const RUN_MS = 5 * 60_000; // messages closer than this by one author are drawn as one run
const TYPING_MS = 3000;
const toolButton =
  "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700 max-sm:h-9 max-sm:w-9";

function dayLabel(iso: string) {
  const d = new Date(iso);
  return isToday(d) ? "Today" : isYesterday(d) ? "Yesterday" : format(d, "d MMM yyyy");
}

const onVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};
const useTabVisible = () => useSyncExternalStore(onVisibility, () => document.visibilityState === "visible", () => false);

export function ChatRoom({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const me = useChat((s) => s.me)!;
  const room = useChat((s) => s.room[boardId]);
  const channel = useRef<RealtimeChannel | null>(null);
  const [typing, setTyping] = useState<string[]>([]);
  const [dropping, setDropping] = useState(false);

  useEffect(() => {
    void enterRoom(boardId);
    const unsubscribe = subscribeTopic(`chat:${boardId}`, {
      onMessage: (m) => onChatEvent(boardId, m),
      onJoined: (ch) => {
        channel.current = ch;
        resyncRoom(boardId); // anything sent between the first load and joining, or while offline
      },
      onPresenceSync: (ch) => {
        const names = new Map<string, string>();
        for (const p of Object.values(ch.presenceState()).flat() as unknown as { user_id?: string; name?: string }[]) {
          if (p.user_id && p.user_id !== me.id) names.set(p.user_id, p.name ?? "Someone");
        }
        setTyping([...names.values()]);
      },
    });
    return () => {
      channel.current = null;
      unsubscribe();
    };
  }, [boardId, me.id]);

  if (!room?.entered || !room.info) {
    return (
      <div className="grid flex-1 place-items-center p-6 text-center text-sm text-slate-500">
        {room?.error ? (
          <div>
            <p className="mb-2">{room.error}</p>
            <button type="button" className="btn-primary" onClick={() => void enterRoom(boardId)}>Try again</button>
          </div>
        ) : (
          "Loading messages…"
        )}
      </div>
    );
  }
  const info = room.info;

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={(e) => {
        if (!info.can_write || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        if (!info.can_write || !e.dataTransfer.files.length) return;
        e.preventDefault();
        addFiles(boardId, [...e.dataTransfer.files]);
      }}
    >
      {info.can_write && info.notice_retention !== (info.retention ?? 0) ? (
        <div role="status" className="flex items-center gap-2 bg-amber-100 px-3 py-2 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
          <span className="flex-1">
            Messages and files in this chat are {retentionText(info.retention)}.
            {info.is_owner ? " You can change this in the board settings." : ""}
          </span>
          <button type="button" className="shrink-0 font-semibold underline" onClick={() => dismissNotice(boardId)}>Got it</button>
        </div>
      ) : null}
      <MessageList boardId={boardId} room={room} info={info} me={me.id} />
      <div aria-live="polite" className="h-4 shrink-0 truncate px-3 text-[11px] text-slate-500">
        {typing.length
          ? typing.length > 2
            ? "Several people are typing…"
            : `${typing.join(" and ")} ${typing.length > 1 ? "are" : "is"} typing…`
          : ""}
      </div>
      {info.can_write ? (
        <Composer boardId={boardId} info={info} channel={channel} onClose={onClose} />
      ) : (
        <p className="border-t border-slate-200 p-3 text-center text-xs text-slate-500 dark:border-slate-700">Read-only: you are not a member of this board.</p>
      )}
      {dropping ? (
        <div className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-lg border-2 border-dashed border-trello bg-white/90 text-sm font-medium dark:bg-slate-900/90">
          Drop files to attach
        </div>
      ) : null}
    </div>
  );
}

function MessageList({ boardId, room, info, me }: { boardId: string; room: RoomState; info: ChatRoomInfo; me: string }) {
  const { messages, pending, divider } = room;
  const jump = useChat((s) => s.jump);
  const visible = useTabVisible();
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // keep the newest message in view
  const prev = useRef({ first: "", height: 0, pending: 0 });
  const [atBottom, setAtBottom] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [reacting, setReacting] = useState<ChatMessage | null>(null);
  const [image, setImage] = useState<ChatFile | null>(null);
  const people = useMemo(() => info.members.filter((p) => p.id !== me), [info.members, me]);
  const last = messages.at(-1);

  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setAtBottom(stick.current);
  }, []);
  const toBottom = useCallback(() => {
    stick.current = true;
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, []);

  // Older page added on top: keep the same messages under the reader's eyes. New at the end: follow.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const p = prev.current;
    const first = messages[0]?.id ?? "";
    if (pending.length > p.pending) stick.current = true; // I just sent something
    if (stick.current) el.scrollTop = el.scrollHeight;
    else if (p.first && first !== p.first && messages.some((m) => m.id === p.first)) el.scrollTop += el.scrollHeight - p.height;
    prev.current = { first, height: el.scrollHeight, pending: pending.length };
  }, [messages, pending]);

  // Opened with unread messages: start at the "New" line.
  useLayoutEffect(() => {
    box.current?.querySelector("[data-divider]")?.scrollIntoView({ block: "center" });
    measure();
  }, [divider, measure]);

  useEffect(() => {
    const el = box.current;
    if (!el || !content.current) return;
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
      prev.current.height = el.scrollHeight;
    });
    ro.observe(content.current);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (visible && atBottom && last) markRead(boardId, last.seq);
  }, [visible, atBottom, last, boardId]);

  // From a quote or a notification: scroll to the message and flash it.
  useEffect(() => {
    if (!jump) return;
    const el = box.current?.querySelector(`[data-message="${jump.id}"]`);
    if (!el) return void jumpTo(boardId, jump);
    stick.current = false;
    el.scrollIntoView({ block: "center" });
    el.animate([{ backgroundColor: "rgb(250 204 21 / 0.5)" }, { backgroundColor: "transparent" }], { duration: 1800 });
    useChat.setState({ jump: null });
  }, [jump, boardId]);

  const onReply = useCallback(
    (m: ChatMessage) => {
      setSelected(null);
      patchDraft(boardId, {
        reply: { id: m.id, seq: m.seq, author_name: m.author_name, excerpt: m.body.replace(/@\[([^\]]*)\]\([^)]*\)/g, "@$1").slice(0, 140) || m.files.map((f) => f.filename).join(", ") },
      });
    },
    [boardId],
  );

  const firstNew = divider === null ? undefined : messages.find((m) => m.seq > divider && m.author_id !== me)?.id;
  const closePicker = useCallback(() => setReacting(null), []);
  const closeImage = useCallback(() => setImage(null), []);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={box}
        onScroll={() => {
          measure();
          if (box.current && box.current.scrollTop < 200) void loadOlder(boardId);
        }}
        className="flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]"
      >
        <div ref={content} className="pb-2 pt-4">
          {room.hasMore ? <p className="pb-2 text-center text-xs text-slate-500">Loading earlier messages…</p> : null}
          {!messages.length && !pending.length ? (
            <p className="px-6 py-16 text-center text-sm text-slate-500">No messages yet.{info.can_write ? " Say hello!" : ""}</p>
          ) : null}
          {messages.map((m, i) => {
            const before = messages[i - 1];
            const day = dayLabel(m.created_at);
            const newDay = !before || dayLabel(before.created_at) !== day;
            const first =
              newDay ||
              m.id === firstNew ||
              before.author_id !== m.author_id ||
              +new Date(m.created_at) - +new Date(before.created_at) > RUN_MS;
            return (
              <Fragment key={m.id}>
                {newDay ? <div className="my-2 text-center text-[11px] font-semibold text-slate-500">{day}</div> : null}
                {m.id === firstNew ? (
                  <div data-divider className="mx-3 my-2 flex items-center gap-2 text-[11px] font-semibold text-red-600 dark:text-red-400">
                    <span className="h-px flex-1 bg-current" />
                    New
                    <span className="h-px flex-1 bg-current" />
                  </div>
                ) : null}
                <MessageRow
                  m={m}
                  me={me}
                  first={first}
                  canWrite={info.can_write}
                  canDelete={info.is_owner}
                  people={people}
                  selected={selected === m.id}
                  onSelect={setSelected}
                  onReply={onReply}
                  onReact={setReacting}
                  onImage={setImage}
                />
              </Fragment>
            );
          })}
          {pending.map((p) => (
            <PendingRow key={p.id} boardId={boardId} p={p} me={me} />
          ))}
        </div>
      </div>

      {!atBottom ? (
        <button
          type="button"
          onClick={toBottom}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-trello px-3 py-1 text-xs font-medium text-white shadow-lg hover:bg-trello-dark"
        >
          {last && info.can_write && last.seq > info.last_read_seq && last.author_id !== me ? "↓ New messages" : "↓ Latest"}
        </button>
      ) : null}

      {reacting ? (
        <EmojiPicker
          onClose={closePicker}
          onPick={(emoji) => {
            void reactTo(reacting, emoji, true);
            setReacting(null);
            setSelected(null);
          }}
        />
      ) : null}
      {image ? <ImageLightbox src={fileUrl(image.id)} alt={image.filename} onClose={closeImage} /> : null}
    </div>
  );
}

function Composer({
  boardId,
  info,
  channel,
  onClose,
}: {
  boardId: string;
  info: ChatRoomInfo;
  channel: React.RefObject<RealtimeChannel | null>;
  onClose: () => void;
}) {
  const me = useChat((s) => s.me)!;
  const draft = useChat((s) => s.drafts[boardId]) ?? EMPTY_DRAFT;
  const picker = useRef<HTMLInputElement>(null);
  const insert = useRef<(text: string) => void>(null);
  const [touch] = useState(touchKeyboard); // phone keyboards have their own emoji key
  const [emoji, setEmoji] = useState(false);
  const closeEmoji = useCallback(() => {
    setEmoji(false);
    insert.current?.("");
  }, []);
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const people = useMemo(() => info.members.filter((p) => p.id !== me.id), [info.members, me.id]);

  const stopTyping = useCallback(() => {
    if (!typing.current) return;
    clearTimeout(typing.current);
    typing.current = null;
    void channel.current?.untrack();
  }, [channel]);
  function startTyping() {
    if (typing.current) clearTimeout(typing.current);
    else void channel.current?.track({ user_id: me.id, name: me.name });
    typing.current = setTimeout(stopTyping, TYPING_MS);
  }
  useEffect(() => stopTyping, [stopTyping]);

  const uploading = draft.files.some((f) => !f.file && !f.error);
  const files = draft.files.flatMap((f) => (f.file ? [f.file] : []));
  const over = plainBody(draft.text.trim()).length - 4000; // same limit as the database
  const canSend = !uploading && over <= 0 && (!!draft.text.trim() || files.length > 0);

  function send() {
    if (!canSend) return;
    sendMessage(boardId, { body: toMarkup(draft.text.trim(), draft.picked), reply: draft.reply, files });
    clearDraft(boardId);
    stopTyping();
  }

  return (
    <form
      className="px-3 pb-3 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {draft.reply ? (
        <div className="mb-2 flex items-center gap-2 border-l-2 border-trello pl-2 text-xs">
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">Replying to {draft.reply.author_name}</div>
            <div className="truncate text-slate-500">{draft.reply.excerpt}</div>
          </div>
          <button type="button" aria-label="Cancel reply" className="p-1" onClick={() => patchDraft(boardId, { reply: null })}>
            <XIcon className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      {draft.files.length ? (
        <ul className="mb-2 flex flex-wrap gap-2">
          {draft.files.map((f) => (
            <li
              key={f.key}
              title={f.name}
              className={`relative flex h-14 max-w-32 items-center overflow-hidden rounded border text-xs ${
                f.error ? "border-red-500 text-red-600 dark:text-red-400" : "border-slate-300 dark:border-slate-600"
              }`}
            >
              {f.preview && !f.error ? (
                <img src={f.preview} alt={f.name} className={`h-14 w-14 object-cover ${f.file ? "" : "opacity-40"}`} />
              ) : (
                <span className="truncate py-1 pl-2 pr-6">{f.error ? `${f.name}: ${f.error}` : f.name}</span>
              )}
              {!f.file && !f.error ? <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[10px] text-white">Uploading…</span> : null}
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => removeFile(boardId, f)}
                className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white"
              >
                <XIcon className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {over > 0 ? (
        <p role="alert" className="mb-1 text-xs text-red-600 dark:text-red-400">
          Too long by {over.toLocaleString("en")} characters (max 4,000).
        </p>
      ) : null}
      <div className="flex items-end gap-1 rounded-xl border border-slate-300 bg-white p-1 focus-within:border-trello focus-within:ring-2 focus-within:ring-trello/30 dark:border-slate-600 dark:bg-slate-800">
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            addFiles(boardId, [...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <ChatInput
          autoFocus
          bare
          insertRef={insert}
          value={draft.text}
          picked={draft.picked}
          people={people}
          placeholder="Write a message"
          onChange={(text) => {
            patchDraft(boardId, { text });
            if (text.trim()) startTyping();
            else stopTyping();
          }}
          onPick={(p) => patchDraft(boardId, (d) => ({ picked: [...d.picked, p] }))}
          onSubmit={send}
          onCancel={() => (draft.reply ? patchDraft(boardId, { reply: null }) : onClose())}
          onFiles={(fs) => addFiles(boardId, fs)}
        />
        <button type="button" aria-label="Attach files" title="Attach files" className={toolButton} onClick={() => picker.current?.click()}>
          <PaperclipIcon className="h-4 w-4" />
        </button>
        {touch ? null : (
          <button type="button" aria-label="Insert emoji" title="Insert emoji (or type :smile)" className={toolButton} onClick={() => setEmoji(true)}>
            <SmileIcon className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          aria-label="Send"
          title="Send"
          disabled={!canSend}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-trello text-white transition hover:bg-trello-dark disabled:bg-transparent disabled:text-slate-400 max-sm:h-9 max-sm:w-9"
        >
          <SendIcon className="h-4 w-4" />
        </button>
      </div>
      {emoji ? (
        <EmojiPicker
          onClose={closeEmoji}
          onPick={(e) => {
            setEmoji(false);
            insert.current?.(e);
          }}
        />
      ) : null}
    </form>
  );
}
