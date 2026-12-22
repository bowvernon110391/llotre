"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { subscribeTopic } from "@/lib/realtime-hub";
import { BACKGROUNDS, BACKGROUND_KEYS } from "@/lib/backgrounds";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errors";
import type { Board, BoardMember } from "@/lib/types";
import { Avatar } from "@/components/avatar";
import { ShareLinkPanel } from "@/components/board/share-link-panel";
import { BackgroundUploadPanel } from "./background-upload";
import { ChatSettings } from "./chat-settings";

export type Invite = { id: string; email: string; accepted_at: string | null; created_at: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function BoardSettings({
  board,
  me,
  animate,
  isOwner,
  members,
  invites,
}: {
  board: Board;
  me: string;
  /** My account setting: play animated backgrounds. */
  animate: boolean;
  isOwner: boolean;
  members: BoardMember[];
  invites: Invite[];
}) {
  const router = useRouter();
  const supabase = getSupabaseBrowser();
  const [title, setTitle] = useState(board.title);
  const [background, setBackground] = useState(board.background);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  // Live: members join/leave, invites added/accepted/cancelled, member renamed, board deleted.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeTopic(`board:${board.id}`, {
      onMessage: (m) => {
        if (m.table === "boards" && m.operation === "DELETE") {
          toast("This board was deleted.");
          router.replace("/boards");
          return;
        }
        if (m.table === "board_members" && m.operation === "DELETE" && m.old_record?.user_id === me) {
          toast("You no longer have access to this board.");
          router.replace("/boards");
          return;
        }
        // boards: background uploaded/removed by someone else
        if (!["boards", "board_invites", "board_members", "profiles"].includes(m.table)) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 300);
      },
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [board.id, me, router]);

  async function run(label: string, fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) {
      toast(`${label} failed: ${friendlyError(error)}`, "error");
      return false;
    }
    router.refresh();
    return true;
  }

  async function saveGeneral(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    if (await run("Saving", () => supabase.from("boards").update({ title: t, background }).eq("id", board.id))) {
      toast("Saved");
    }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const addr = email.trim().toLowerCase();
    if (!EMAIL_RE.test(addr)) return toast("Enter a valid email address", "error");
    if (members.some((m) => m.profile?.email === addr)) return toast("Already a member");
    const ok = await run("Invite", () => supabase.from("board_invites").insert({ board_id: board.id, email: addr }));
    if (ok) {
      setEmail("");
      toast(`Invited ${addr}. They'll get access once their account is approved.`);
    }
  }

  return (
    <>
      <Section title="General">
        <form onSubmit={saveGeneral} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Title</span>
            <input className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Background</span>
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
              {BACKGROUND_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  title={BACKGROUNDS[k].label}
                  onClick={() => setBackground(k)}
                  style={{ background: BACKGROUNDS[k].css }}
                  className={`h-10 rounded ${background === k ? "ring-2 ring-trello ring-offset-2 dark:ring-offset-slate-900" : ""}`}
                />
              ))}
            </div>
          </div>
          <button type="submit" disabled={busy} className="btn-primary">Save</button>
        </form>
      </Section>

      <Section title="Background image or animation">
        <BackgroundUploadPanel board={board} animate={animate} />
      </Section>

      <Section title={`Members (${members.length})`}>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {members.map((m) => {
            const name = m.profile?.full_name ?? m.profile?.email ?? "Unknown";
            const self = m.user_id === me;
            return (
              <li key={m.user_id} className="flex items-center gap-3 py-2.5">
                <Avatar name={name} url={m.profile?.avatar_url} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {name} {self ? <span className="text-slate-500">(you)</span> : null}
                  </div>
                  <div className="truncate text-xs text-slate-500">{m.profile?.email}</div>
                </div>
                <span className="text-xs text-slate-500">{m.role}</span>
                {m.role !== "owner" && (isOwner || self) ? (
                  <button
                    disabled={busy}
                    className="btn-subtle text-red-600"
                    onClick={async () => {
                      if (!confirm(self ? "Leave this board?" : `Remove ${name} from this board?`)) return;
                      const ok = await run("Remove", () =>
                        supabase.from("board_members").delete().eq("board_id", board.id).eq("user_id", m.user_id),
                      );
                      if (ok && self) router.replace("/boards");
                    }}
                  >
                    {self ? "Leave" : "Remove"}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>

        {isOwner ? (
          <>
            <form onSubmit={invite} className="mt-5 flex gap-2">
              <input
                type="email"
                className="input"
                placeholder="Invite by Google email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button type="submit" disabled={busy || !email} className="btn-primary shrink-0">Invite</button>
            </form>
            {invites.length ? (
              <div className="mt-4">
                <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Pending invites</div>
                <ul className="space-y-1">
                  {invites.map((i) => (
                    <li key={i.id} className="flex items-center justify-between rounded bg-slate-50 px-3 py-1.5 text-sm dark:bg-slate-800">
                      <span className="truncate">{i.email}</span>
                      <button
                        disabled={busy}
                        className="text-xs text-red-600 hover:underline"
                        onClick={() => run("Cancel invite", () => supabase.from("board_invites").delete().eq("id", i.id))}
                      >
                        Cancel
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">
                  Invitees get access automatically once they sign in with that Google account and an admin approves them.
                </p>
              </div>
            ) : null}
          </>
        ) : null}
      </Section>

      <Section title="Share link">
        <ShareLinkPanel boardId={board.id} isOwner={isOwner} />
      </Section>

      {isOwner ? (
        <Section title="Chat">
          <ChatSettings board={board} />
        </Section>
      ) : null}

      {isOwner ? (
        <Section title="Danger zone">
          <button
            disabled={busy}
            className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            onClick={async () => {
              const typed = prompt(`This permanently deletes the board, its lists and cards.\nType the board title to confirm:`);
              if (typed !== board.title) return;
              const { error } = await supabase.from("boards").delete().eq("id", board.id);
              if (error) return toast(`Delete failed: ${friendlyError(error)}`, "error");
              router.replace("/boards");
              router.refresh();
            }}
          >
            Delete board
          </button>
        </Section>
      ) : null}
    </>
  );
}
