"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { BACKGROUNDS, BACKGROUND_KEYS, backgroundCss } from "@/lib/backgrounds";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errors";
import { keyBetween } from "@/lib/positions";
import { Modal } from "@/components/modal";

const STARTER_LISTS = ["To Do", "Doing", "Done"];

export function CreateBoardDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [background, setBackground] = useState("blue");
  const [starter, setStarter] = useState(true);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    setBusy(true);
    const supabase = getSupabaseBrowser();
    const id = crypto.randomUUID();
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("boards")
      .insert({ id, title: t, background, owner_id: auth.user?.id });
    if (!error && starter) {
      let pos: string | null = null;
      const lists = STARTER_LISTS.map((name) => {
        pos = keyBetween(pos, null);
        return { board_id: id, title: name, position: pos };
      });
      await supabase.from("lists").insert(lists);
    }
    if (error) {
      setBusy(false);
      toast(`Couldn't create board: ${friendlyError(error)}`, "error");
      return;
    }
    // /boards stays mounted (hidden Activity) after navigating; close so it isn't still open on return
    onClose();
    router.push(`/boards/${id}`);
  }

  return (
    <Modal onClose={onClose} title="Create board">
      <form onSubmit={submit} className="space-y-4">
        <div
          className="flex h-28 items-center justify-center rounded-md text-lg font-semibold text-white"
          style={{ background: backgroundCss(background) }}
        >
          <span className="drop-shadow">{title || "Board title"}</span>
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Background</div>
          <div className="grid grid-cols-8 gap-1.5">
            {BACKGROUND_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                title={BACKGROUNDS[k].label}
                onClick={() => setBackground(k)}
                style={{ background: BACKGROUNDS[k].css }}
                className={`h-8 rounded ${background === k ? "ring-2 ring-trello ring-offset-2 dark:ring-offset-slate-900" : ""}`}
              />
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Board title *</span>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className="input"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={starter} onChange={(e) => setStarter(e.target.checked)} />
          Start with To Do / Doing / Done lists
        </label>
        <button type="submit" disabled={busy || !title.trim()} className="btn-primary w-full">
          {busy ? "Creating…" : "Create"}
        </button>
      </form>
    </Modal>
  );
}
