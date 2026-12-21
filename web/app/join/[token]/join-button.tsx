"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export function JoinButton({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);

  async function join() {
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabaseBrowser().rpc("join_board_by_link", { p_token: token });
    setBusy(false);
    if (error) return setError(error.message);
    const row = (data as { board_id: string; result: string }[] | null)?.[0];
    if (!row) return setError("Something went wrong");
    if (row.result === "queued") return setQueued(true);
    // just approved: refresh the JWT so app_status = approved before entering
    if (row.result === "approved") await getSupabaseBrowser().auth.refreshSession();
    router.replace(`/boards/${row.board_id}`);
  }

  if (queued) {
    return (
      <p className="mt-6 rounded bg-green-50 px-3 py-2 text-sm text-green-800 dark:bg-green-900/40 dark:text-green-200">
        Done! You&apos;ll be added to this board automatically once an admin approves your account.
      </p>
    );
  }

  return (
    <>
      {error ? <p className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      <button onClick={join} disabled={busy} className="btn-primary mt-6 w-full py-2">
        {busy ? "Joining…" : "Join board"}
      </button>
    </>
  );
}
