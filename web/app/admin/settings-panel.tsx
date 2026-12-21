"use client";

import { useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export function SettingsPanel({ autoApprove }: { autoApprove: boolean }) {
  const [on, setOn] = useState(autoApprove);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !on;
    setBusy(true);
    setError(null);
    setOn(next);
    const { error } = await getSupabaseBrowser().rpc("set_app_setting", {
      p_key: "auto_approve_share_links",
      p_value: next ? "on" : "off",
    });
    setBusy(false);
    if (error) {
      setOn(!next);
      setError("Couldn't save the setting");
    }
  }

  return (
    <section className="mt-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="font-semibold">Settings</h2>
      <label className="mt-3 flex cursor-pointer items-start gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          disabled={busy}
          onClick={toggle}
          className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
            on ? "bg-trello" : "bg-slate-300 dark:bg-slate-700"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
              on ? "translate-x-5" : ""
            }`}
          />
        </button>
        <span className="text-sm">
          <span className="block font-medium">Auto-approve people who join through a share link</span>
          <span className="block text-slate-500">
            New accounts that open a valid board share link are approved and added right away. Other signups still wait
            for you below. Turning this on doesn&apos;t approve anyone who is already pending.
          </span>
          {error ? <span className="mt-1 block text-red-600">{error}</span> : null}
        </span>
      </label>
    </section>
  );
}
