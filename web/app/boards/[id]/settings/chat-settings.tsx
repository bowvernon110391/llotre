"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { toast } from "@/lib/toast";
import type { Board } from "@/lib/types";

const OPTIONS = [
  { value: 30, label: "After 30 days" },
  { value: 90, label: "After 3 months" },
  { value: 365, label: "After 1 year" },
  { value: 0, label: "Never" },
];
const count = (n: number) => `${n.toLocaleString("en")} message${n === 1 ? "" : "s"}`;

/** Owner only: automatic deletion and "Clear chat". */
export function ChatSettings({ board }: { board: Board }) {
  const router = useRouter();
  const supabase = getSupabaseBrowser();
  const [busy, setBusy] = useState(false);

  async function setRetention(days: number) {
    setBusy(true);
    try {
      if (days) {
        const { data, error } = await supabase.rpc("chat_retention_preview", { p_board: board.id, p_days: days });
        if (error) throw error;
        if (data && !confirm(`This permanently deletes ${count(data)} right now, including files. Continue?`)) return;
      }
      const { error } = await supabase.rpc("chat_set_retention", { p_board: board.id, p_days: days || null });
      if (error) throw error;
      toast("Saved. Members see a notice next time they open the chat.");
      router.refresh();
    } catch (e) {
      toast(`Saving failed: ${friendlyError(e)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!confirm("Permanently delete all messages and files in this board's chat, for everyone?")) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("chat_clear", { p_board: board.id });
    setBusy(false);
    if (error) toast(`Clearing failed: ${friendlyError(error)}`, "error");
    else toast(data ? `Deleted ${count(data)}` : "The chat is already empty");
  }

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Delete messages and files automatically</span>
        <select
          className="input sm:w-60"
          disabled={busy}
          value={board.chat_retention_days ?? 0}
          onChange={(e) => void setRetention(Number(e.target.value))}
        >
          {OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={clear}
        className="rounded border border-red-600 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950"
      >
        Clear chat
      </button>
    </div>
  );
}
