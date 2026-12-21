"use client";

import { useCallback, useEffect, useState } from "react";
import { format, formatDistanceToNowStrict, isPast } from "date-fns";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { subscribeTopic } from "@/lib/realtime-hub";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errors";

type Link = { token: string; expires_at: string; max_uses: number | null; use_count: number };

const EXPIRY = [
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "1 day" },
  { hours: 168, label: "7 days" },
];
const LIMITS: { value: number | null; label: string }[] = [
  { value: null, label: "No limit" },
  { value: 1, label: "1 use" },
  { value: 5, label: "5 uses" },
  { value: 10, label: "10 uses" },
  { value: 25, label: "25 uses" },
];

/**
 * Share link: anyone with the link (and a Google account) can join as editor.
 * Owner: create / reset / turn off, with expiry (1h/1d/7d) and optional use limit.
 * Other members can see and copy an active link.
 */
export function ShareLinkPanel({ boardId, isOwner }: { boardId: string; isOwner: boolean }) {
  const supabase = getSupabaseBrowser();
  const [link, setLink] = useState<Link | null | undefined>(undefined); // undefined = loading
  const [hours, setHours] = useState(168);
  const [limit, setLimit] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("board_share_links")
      .select("token, expires_at, max_uses, use_count")
      .eq("board_id", boardId)
      .maybeSingle();
    setLink((data as Link | null) ?? null);
  }, [supabase, boardId]);

  useEffect(() => {
    let cancelled = false;
    const fetchLink = () =>
      supabase
        .from("board_share_links")
        .select("token, expires_at, max_uses, use_count")
        .eq("board_id", boardId)
        .maybeSingle()
        .then(({ data }: { data: unknown }) => !cancelled && setLink((data as Link | null) ?? null));
    void fetchLink();
    // live: owner created / reset / turned off the link, or someone used it (use_count)
    const unsubscribe = subscribeTopic(`board:${boardId}`, {
      onMessage: (m) => {
        if (m.table === "board_share_links") void fetchLink();
      },
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [supabase, boardId]);

  async function create() {
    setBusy(true);
    const { error } = await supabase.rpc("rotate_share_link", { p_board: boardId, p_hours: hours, p_max_uses: limit });
    setBusy(false);
    if (error) return toast(`Couldn't create link: ${friendlyError(error)}`, "error");
    setCopied(false);
    await load();
  }

  async function turnOff() {
    if (!confirm("Turn off the share link? People who haven't joined yet won't be able to use it.")) return;
    setBusy(true);
    const { error } = await supabase.rpc("disable_share_link", { p_board: boardId });
    setBusy(false);
    if (error) return toast(`Couldn't turn off link: ${friendlyError(error)}`, "error");
    await load();
  }

  const url = link ? `${typeof window !== "undefined" ? window.location.origin : ""}/join/${link.token}` : "";
  const expired = !!link && isPast(new Date(link.expires_at));
  const usedUp = !!link && link.max_uses !== null && link.use_count >= link.max_uses;
  const active = !!link && !expired && !usedUp;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Couldn't copy — select the link and copy it manually", "error");
    }
  }

  const options = isOwner ? (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
        Expires after
        <select className="input mt-1" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          {EXPIRY.map((o) => (
            <option key={o.hours} value={o.hours}>{o.label}</option>
          ))}
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
        Use limit
        <select
          className="input mt-1"
          value={limit ?? ""}
          onChange={(e) => setLimit(e.target.value ? Number(e.target.value) : null)}
        >
          {LIMITS.map((o) => (
            <option key={o.label} value={o.value ?? ""}>{o.label}</option>
          ))}
        </select>
      </label>
    </div>
  ) : null;

  if (link === undefined) return <div className="p-3 text-center text-sm text-slate-500">Loading…</div>;

  return (
    <div className="text-sm">
      <p className="text-slate-600 dark:text-slate-400">
        Anyone with the link can join this board as an editor (new accounts still need admin approval).
      </p>

      {link && active ? (
        <>
          <div className="mt-3 flex gap-1.5">
            <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="input font-mono text-xs" aria-label="Share link" />
            <button onClick={copy} className="btn-primary shrink-0">{copied ? "Copied!" : "Copy"}</button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Expires in {formatDistanceToNowStrict(new Date(link.expires_at))} ({format(new Date(link.expires_at), "d MMM yyyy, HH:mm")})
            {" · "}
            {link.max_uses === null ? `used ${link.use_count}×` : `${link.use_count} of ${link.max_uses} uses`}
          </p>
        </>
      ) : link ? (
        <p className="mt-3 rounded bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
          {expired
            ? `The link expired ${formatDistanceToNowStrict(new Date(link.expires_at), { addSuffix: true })}.`
            : `The link reached its limit of ${link.max_uses} use${link.max_uses === 1 ? "" : "s"}.`}
          {isOwner ? " Create a new one below." : " Ask the board owner for a new one."}
        </p>
      ) : !isOwner ? (
        <p className="mt-3 text-xs text-slate-500">No share link yet. Ask the board owner to create one.</p>
      ) : null}

      {isOwner ? (
        <>
          {options}
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={create} disabled={busy} className={link ? "btn-subtle bg-slate-100 dark:bg-slate-700" : "btn-primary"}>
              {link ? "Reset link" : "Create link"}
            </button>
            {link ? (
              <button onClick={turnOff} disabled={busy} className="btn-subtle text-red-600">Turn off</button>
            ) : null}
          </div>
          {link ? (
            <p className="mt-1.5 text-xs text-slate-500">Reset makes a new link with the options above; the old link stops working.</p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
