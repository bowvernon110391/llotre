import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile } from "@/lib/auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { backgroundCss } from "@/lib/backgrounds";
import { JoinButton } from "./join-button";

/** Share-link landing page: preview the board, then join. */
export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const profile = await getProfile();
  if (!profile) redirect(`/login?next=${encodeURIComponent(`/join/${token}`)}`);

  const supabase = await getSupabaseServer();
  const { data } = await supabase.rpc("share_link_info", { p_token: token });
  const info = (
    data as
      | { board_id: string; title: string; background: string; already_member: boolean; status: "ok" | "expired" | "used_up" }[]
      | null
  )?.[0];

  if (info?.already_member) redirect(`/boards/${info.board_id}`);
  const autoApprove =
    profile.status === "pending" ? ((await supabase.rpc("auto_approve_enabled")).data as boolean | null) === true : false;

  return (
    <main
      className="flex flex-1 items-center justify-center p-6"
      style={{ background: info ? backgroundCss(info.background) : "#0079bf" }}
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-8 text-center shadow-xl dark:bg-slate-900">
        {!info ? (
          <>
            <h1 className="text-lg font-semibold">This link doesn&apos;t work</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              The share link is invalid, or the board owner reset or turned it off. Ask them for a new one.
            </p>
            <Link href="/boards" className="btn-primary mt-6 inline-block">Go to my boards</Link>
          </>
        ) : info.status !== "ok" ? (
          <>
            <h1 className="text-lg font-semibold">
              {info.status === "expired" ? "This link has expired" : "This link has been used up"}
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              The invite to <span className="font-medium">{info.title}</span>{" "}
              {info.status === "expired" ? "is no longer valid" : "has reached its use limit"}. Ask the board owner for a new link.
            </p>
            <Link href="/boards" className="btn-primary mt-6 inline-block">Go to my boards</Link>
          </>
        ) : profile.status === "rejected" ? (
          <>
            <h1 className="text-lg font-semibold">Access denied</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">An admin has declined this account.</p>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-500">You&apos;ve been invited to join</p>
            <h1 className="mt-1 break-words text-2xl font-bold">{info.title}</h1>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
              Signed in as <span className="font-medium">{profile.email}</span>
            </p>
            {profile.status === "pending" && !autoApprove ? (
              <p className="mt-3 rounded bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                Your account still needs admin approval. Join now and you&apos;ll get access to this board as soon as
                you&apos;re approved.
              </p>
            ) : null}
            <JoinButton token={token} />
          </>
        )}
      </div>
    </main>
  );
}
