"use client";

/* eslint-disable @next/next/no-img-element -- authenticated same-origin route */
import { memo, useState } from "react";
import { format } from "date-fns";
import { Avatar } from "@/components/avatar";
import { PaperclipIcon, PencilIcon, ReplyIcon, SmileIcon, TrashIcon } from "@/components/icons";
import type { Person } from "@/components/mention-picker";
import { mentionsIn, plainBody, toMarkup } from "@/lib/mentions";
import {
  deleteMessage,
  discardMessage,
  editMessage,
  fileUrl,
  jumpTo,
  reactTo,
  retryMessage,
  type ChatFile,
  type ChatMessage,
  type PendingMessage,
} from "@/lib/store/chat-store";
import { ChatInput } from "./chat-input";
import { ChatText } from "./chat-text";

const isImage = (mime: string) => /^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(mime);
const bytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);

function Files({ files, onImage }: { files: ChatFile[]; onImage: (f: ChatFile) => void }) {
  if (!files.length) return null;
  return (
    <div className="mt-1 flex flex-col items-start gap-1">
      {files.map((f) =>
        isImage(f.mime) ? (
          <button key={f.id} type="button" aria-label={`Open image ${f.filename}`} onClick={() => onImage(f)} className="max-w-full">
            <img
              src={fileUrl(f.id)}
              alt={f.filename}
              loading="lazy"
              className="max-h-60 max-w-full cursor-zoom-in rounded object-contain"
              // reserve the space so the list doesn't jump while images load
              style={
                f.width && f.height
                  ? { aspectRatio: `${f.width} / ${f.height}`, width: Math.min(f.width, 260, (240 * f.width) / f.height) }
                  : undefined
              }
            />
          </button>
        ) : (
          <a
            key={f.id}
            href={fileUrl(f.id)}
            download={f.filename}
            className="flex max-w-full items-center gap-1.5 rounded border border-slate-300 bg-white px-2 py-1 text-xs hover:border-trello dark:border-slate-600 dark:bg-slate-800"
          >
            <PaperclipIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{f.filename}</span>
            <span className="shrink-0 text-slate-500">{bytes(f.size_bytes)}</span>
          </a>
        ),
      )}
    </div>
  );
}

const bubble = (mine: boolean) =>
  `min-w-0 max-w-full rounded-lg px-2.5 py-1.5 ${mine ? "bg-trello/15 dark:bg-trello/30" : "bg-slate-100 dark:bg-slate-800"}`;

function Quote({ author, excerpt, onClick }: { author: string; excerpt: string; onClick?: () => void }) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className="mb-1 block w-full min-w-0 cursor-pointer border-l-2 border-trello pl-2 text-left text-xs text-slate-600 dark:text-slate-400"
    >
      <span className="block truncate font-semibold">{author}</span>
      <span className="block truncate">{excerpt}</span>
    </button>
  );
}

export const MessageRow = memo(function MessageRow({
  m,
  me,
  first,
  canWrite,
  canDelete,
  people,
  selected,
  onSelect,
  onReply,
  onReact,
  onImage,
}: {
  m: ChatMessage;
  me: string;
  /** First of a run by the same author: shows name, avatar and time. */
  first: boolean;
  canWrite: boolean;
  canDelete: boolean;
  people: Person[];
  /** Tapped (touch screens have no hover): action buttons stay visible. */
  selected: boolean;
  onSelect: (id: string | null) => void;
  onReply: (m: ChatMessage) => void;
  onReact: (m: ChatMessage) => void;
  onImage: (f: ChatFile) => void;
}) {
  const mine = m.author_id === me;
  const [edit, setEdit] = useState<{ text: string; picked: { name: string; userId: string }[] } | null>(null);
  const actions = canWrite && !m.deleted_at && !edit;

  async function saveEdit() {
    if (!edit) return;
    const body = toMarkup(edit.text.trim(), edit.picked);
    if (!body && !m.files.length) return;
    if (body === m.body || (await editMessage(m, body))) setEdit(null);
  }

  return (
    <div
      data-message={m.id}
      className={`group/msg relative flex gap-2 rounded px-3 ${first ? "mt-2.5" : "mt-0.5"} ${mine ? "flex-row-reverse" : ""}`}
      onClick={(e) => {
        if (!(e.target as Element).closest("a,button,textarea")) onSelect(selected ? null : m.id);
      }}
    >
      {mine ? null : (
        <div className="w-7 shrink-0">{first ? <Avatar name={m.author_name} url={m.author_avatar} size={28} /> : null}</div>
      )}
      <div className={`flex min-w-0 flex-col ${edit ? "flex-1" : "max-w-[85%]"} ${mine ? "items-end" : "items-start"}`}>
        {first ? (
          <div className="mb-0.5 flex max-w-full items-baseline gap-1.5 text-xs">
            {mine ? null : <span className="truncate font-semibold">{m.author_name}</span>}
            <time dateTime={m.created_at} className="shrink-0 text-slate-500">
              {format(new Date(m.created_at), "HH:mm")}
            </time>
          </div>
        ) : null}

        {m.deleted_at ? (
          <div className="rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs italic text-slate-500 dark:border-slate-600">
            Message deleted
          </div>
        ) : edit ? (
          <div className="w-full">
            <ChatInput
              autoFocus
              value={edit.text}
              picked={edit.picked}
              people={people}
              placeholder="Edit message"
              onChange={(text) => setEdit((e) => e && { ...e, text })}
              onPick={(p) => setEdit((e) => e && { ...e, picked: [...e.picked, p] })}
              onSubmit={saveEdit}
              onCancel={() => setEdit(null)}
            />
            <div className="mt-1 flex justify-end gap-1">
              <button type="button" className="btn-subtle" onClick={() => setEdit(null)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={saveEdit}>Save</button>
            </div>
          </div>
        ) : (
          <div className={bubble(mine)} title={format(new Date(m.created_at), "d MMM yyyy, HH:mm")}>
            {m.reply ? (
              <Quote author={m.reply.author_name} excerpt={m.reply.excerpt} onClick={() => void jumpTo(m.board_id, m.reply!)} />
            ) : null}
            {m.body ? <ChatText body={m.body} me={me} /> : null}
            <Files files={m.files} onImage={onImage} />
            {m.edited_at ? <span className="text-[11px] text-slate-500">(edited)</span> : null}
          </div>
        )}

        {m.reactions.length ? (
          <div className="mt-1 flex flex-wrap gap-1">
            {m.reactions.map((r) => {
              const on = r.users.some((u) => u.id === me);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  disabled={!canWrite}
                  aria-pressed={on}
                  title={r.users.map((u) => u.name).join(", ")}
                  onClick={() => void reactTo(m, r.emoji, !on)}
                  className={`rounded-full border px-1.5 py-0.5 text-xs leading-none ${
                    on ? "border-trello bg-trello/15" : "border-slate-300 dark:border-slate-600"
                  }`}
                >
                  {r.emoji} <span className="tabular-nums">{r.users.length}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {actions ? (
        <div
          className={`absolute -top-3 z-10 rounded-md border border-slate-200 bg-white text-slate-600 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 ${
            mine ? "left-3" : "right-3"
          } ${selected ? "flex" : "hidden focus-within:flex [@media(hover:hover)]:group-hover/msg:flex"}`}
        >
          <Action label="React" onClick={() => onReact(m)}><SmileIcon className="h-4 w-4" /></Action>
          <Action label="Reply" onClick={() => onReply(m)}><ReplyIcon className="h-4 w-4" /></Action>
          {mine ? (
            <Action label="Edit" onClick={() => setEdit({ text: plainBody(m.body), picked: mentionsIn(m.body) })}>
              <PencilIcon className="h-4 w-4" />
            </Action>
          ) : null}
          {mine || canDelete ? (
            <Action label="Delete" onClick={() => confirm("Delete this message?") && void deleteMessage(m)}>
              <TrashIcon className="h-4 w-4" />
            </Action>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});

function Action({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="p-1.5 hover:bg-slate-100 max-sm:p-2 dark:hover:bg-slate-700">
      {children}
    </button>
  );
}

export function PendingRow({ boardId, p, me }: { boardId: string; p: PendingMessage; me: string }) {
  return (
    <div className="mt-2.5 flex flex-col items-end px-3">
      <div className={`${bubble(true)} max-w-[85%] ${p.error ? "" : "opacity-60"}`}>
        {p.reply ? <Quote author={p.reply.author_name} excerpt={p.reply.excerpt} /> : null}
        {p.body ? <ChatText body={p.body} me={me} /> : null}
        <Files files={p.files} onImage={() => {}} />
      </div>
      {p.error ? (
        <div role="alert" className="mt-0.5 text-right text-xs text-red-600 dark:text-red-400">
          Not sent: {p.error}{" "}
          <button type="button" className="underline" onClick={() => retryMessage(boardId, p)}>Retry</button>{" "}
          <button type="button" className="underline" onClick={() => discardMessage(boardId, p.id)}>Discard</button>
        </div>
      ) : null}
    </div>
  );
}
