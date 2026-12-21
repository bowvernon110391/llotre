"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";

/**
 * Polls the user's profile status. Once approved, refreshes the session so the
 * new JWT carries app_status=approved, then navigates to /boards.
 */
export function ApprovalWatcher({ approved }: { approved: boolean }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    let stopped = false;

    async function check(isApproved: boolean) {
      if (!isApproved) return false;
      await supabase.auth.refreshSession();
      if (!stopped) router.replace("/boards");
      return true;
    }

    async function poll() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data } = await supabase.from("profiles").select("status").eq("id", auth.user.id).single();
      await check(data?.status === "approved");
    }

    check(approved);
    const timer = setInterval(poll, 10_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [approved, router]);

  return null;
}
