"use client";

import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { useBoard, useComments, memberName } from "@/lib/store/board-store";
import { addComment, deleteComment, editComment } from "@/lib/mutations/card";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { describeActivity } from "@/lib/activity";
import type { Activity, Comment } from "@/lib/types";
import { Avatar } from "@/components/avatar";
import { CommentIcon } from "@/components/icons";
import { CommentBody, MentionInput, type Picked } from "./mention-input";
import { mentionsIn, plainBody, toMarkup } from "@/lib/mentions";

type Entry = { kind: "comment"; at: string; c: Comment } | { kind: "activity"; at: string; a: Activity };

export function CommentsSection({ cardId }: { cardId: string }) {
  const comments = useComments(cardId);
  const me = useBoard((s) => s.me);
  const members = useBoard((s) => s.members);
  const lists = useBoard((s) => s.lists);
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [editing, setEditing] = useState<{ id: string; body: string; picked: Picked[] } | null>(null);

  useEffect(() => {
    if (!showDetails) return;
    let cancelled = false;
    void getSupabaseBrowser()
      .from("activities")
      .select("*")
      .eq("card_id", cardId)
      .neq("type", "comment_added")
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data }: { data: unknown }) => !cancelled && setActivities((data ?? []) as Activity[]));
    return () => {
      cancelled = true;
    };
  }, [showDetails, cardId]);

  const entries: Entry[] = [
    ...comments.map((c) => ({ kind: "comment" as const, at: c.created_at, c })),
    ...(showDetails ? (activities ?? []).map((a) => ({ kind: "activity" as const, at: a.created_at, a })) : []),
  ].sort((x, y) => (x.at < y.at ? 1 : -1));

  const meMember = members[me];

  function submit() {
    const body = toMarkup(draft.trim(), picked);
    if (!body) return;
    void addComment(cardId, body);
    setDraft("");
    setPicked([]);
    setFocused(false);
  }

  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <CommentIcon className="h-5 w-5 text-slate-500" />
        <h3 className="flex-1 font-semibold">Activity</h3>
        <button className="btn-subtle bg-slate-100 text-xs dark:bg-slate-800" onClick={() => setShowDetails((s) => !s)}>
          {showDetails ? "Hide details" : "Show details"}
        </button>
      </div>

      <div className="mb-4 flex gap-2">
        <Avatar name={memberName(meMember)} url={meMember?.profile?.avatar_url} size={32} />
        <div className="flex-1">
          <MentionInput
            value={draft}
            onChange={setDraft}
            picked={picked}
            onPick={setPicked}
            rows={focused ? 3 : 1}
            placeholder="Write a comment… (type @ to mention)"
            onFocus={() => setFocused(true)}
            onSubmit={submit}
          />
          {focused ? (
            <div className="mt-1 flex gap-1">
              <button className="btn-primary" disabled={!draft.trim()} onMouseDown={(e) => e.preventDefault()} onClick={submit}>
                Save
              </button>
              <button className="btn-subtle" onClick={() => { setFocused(false); setDraft(""); setPicked([]); }}>Cancel</button>
            </div>
          ) : null}
        </div>
      </div>

      <ul className="space-y-3">
        {entries.map((e) => {
          if (e.kind === "activity") {
            const m = e.a.actor_id ? members[e.a.actor_id] : undefined;
            return (
              <li key={`a-${e.a.id}`} className="flex gap-2 text-sm">
                <Avatar name={memberName(m)} url={m?.profile?.avatar_url} size={32} />
                <div className="pt-1">
                  <span className="font-semibold">{memberName(m)}</span>{" "}
                  <span className="text-slate-700 dark:text-slate-300">{describeActivity(e.a, lists, members)}</span>
                  <div className="text-xs text-slate-500">{formatDistanceToNow(new Date(e.a.created_at), { addSuffix: true })}</div>
                </div>
              </li>
            );
          }
          const c = e.c;
          const m = members[c.author_id];
          const own = c.author_id === me;
          return (
            <li key={`c-${c.id}`} className="flex gap-2 text-sm">
              <Avatar name={memberName(m)} url={m?.profile?.avatar_url} size={32} />
              <div className="min-w-0 flex-1">
                <div>
                  <span className="font-semibold">{memberName(m)}</span>{" "}
                  <span className="text-xs text-slate-500">
                    {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
                    {c.updated_at !== c.created_at ? " (edited)" : ""}
                  </span>
                </div>
                {editing?.id === c.id ? (
                  <div className="mt-1">
                    <MentionInput
                      autoFocus
                      value={editing.body}
                      onChange={(body) => setEditing((ed) => ed && { ...ed, body })}
                      picked={editing.picked}
                      onPick={(p) => setEditing((ed) => ed && { ...ed, picked: p })}
                      onCancel={() => setEditing(null)}
                    />
                    <div className="mt-1 flex gap-1">
                      <button
                        className="btn-primary"
                        disabled={!editing.body.trim()}
                        onClick={() => {
                          const body = toMarkup(editing.body.trim(), editing.picked);
                          if (body !== c.body) void editComment(c.id, body);
                          setEditing(null);
                        }}
                      >
                        Save
                      </button>
                      <button className="btn-subtle" onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-white px-3 py-2 shadow-[0_1px_1px_rgba(9,30,66,0.25)] dark:bg-slate-800">
                    <CommentBody body={c.body} me={me} />
                  </div>
                )}
                {own && editing?.id !== c.id ? (
                  <div className="mt-1 flex gap-3 text-xs text-slate-500">
                    <button className="underline" onClick={() => setEditing({ id: c.id, body: plainBody(c.body), picked: mentionsIn(c.body) })}>Edit</button>
                    <button className="underline" onClick={() => confirm("Delete this comment?") && deleteComment(c.id)}>
                      Delete
                    </button>
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
