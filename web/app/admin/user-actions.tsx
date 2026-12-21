"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function UserActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(action: "approve" | "reject") {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Failed");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      {error ? <span className="text-xs text-red-600">{error}</span> : null}
      {status !== "approved" ? (
        <button
          disabled={busy}
          onClick={() => act("approve")}
          className="rounded bg-trello px-3 py-1.5 text-sm font-medium text-white hover:bg-trello-dark disabled:opacity-50"
        >
          Approve
        </button>
      ) : null}
      {status !== "rejected" ? (
        <button
          disabled={busy}
          onClick={() => act("reject")}
          className="rounded bg-slate-200 px-3 py-1.5 text-sm font-medium hover:bg-slate-300 disabled:opacity-50 dark:bg-slate-700 dark:hover:bg-slate-600"
        >
          {status === "approved" ? "Revoke" : "Reject"}
        </button>
      ) : null}
    </div>
  );
}
