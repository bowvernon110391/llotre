import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { backgroundTileCss, type BackgroundUpload } from "@/lib/backgrounds";
import { getSupabaseServer } from "@/lib/supabase/server";
import { AppHeader } from "@/components/app-header";
import { Avatar } from "@/components/avatar";
import { UserActions } from "./user-actions";
import { SettingsPanel } from "./settings-panel";

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  approved: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  rejected: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
};

export default async function AdminPage() {
  const me = await requireAdmin();
  const supabase = await getSupabaseServer();
  const { data: users } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url, role, status, created_at")
    .order("created_at", { ascending: false });
  const { data: settings } = await supabase.rpc("get_app_settings");
  const { data: boardRows } = await supabase
    .from("boards")
    .select(
      "id, title, background, background_upload, owner_id, archived_at, created_at, owner:profiles!owner_id(full_name, email), board_members(user_id), cards(count)",
    )
    .order("created_at", { ascending: false });
  type AdminBoard = {
    id: string;
    title: string;
    background: string;
    background_upload: BackgroundUpload | null;
    archived_at: string | null;
    owner: { full_name: string | null; email: string } | null;
    board_members: { user_id: string }[];
    cards: { count: number }[];
  };
  const boards = (boardRows ?? []) as unknown as AdminBoard[];
  const autoApprove = (settings as { auto_approve_share_links?: boolean } | null)?.auto_approve_share_links ?? false;

  const pendingCount = users?.filter((u) => u.status === "pending").length ?? 0;

  return (
    <div className="flex flex-1 flex-col bg-slate-50 dark:bg-slate-950">
      <AppHeader profile={me} />
      <main className="mx-auto w-full max-w-4xl p-4 sm:p-6">
        <h1 className="text-xl font-semibold">Admin</h1>
        <SettingsPanel autoApprove={autoApprove} />
        <h2 className="mt-8 text-lg font-semibold">Users</h2>
        <p className="mt-1 text-sm text-slate-500">
          {pendingCount ? `${pendingCount} waiting for approval.` : "No one is waiting for approval."}
        </p>
        <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {users?.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Avatar name={u.full_name ?? u.email} url={u.avatar_url} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {u.full_name ?? u.email}
                  {u.role === "admin" ? <span className="ml-2 text-xs font-normal text-slate-500">admin</span> : null}
                </div>
                <div className="truncate text-sm text-slate-500">{u.email}</div>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[u.status]}`}>
                {u.status}
              </span>
              {u.id !== me.id ? <UserActions id={u.id} status={u.status} /> : null}
            </li>
          ))}
        </ul>

        <h2 className="mt-8 text-lg font-semibold">All boards</h2>
        <p className="mt-1 text-sm text-slate-500">
          Boards you&apos;re not a member of open read-only. Members don&apos;t see you there.
        </p>
        <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {boards.length === 0 ? <li className="px-4 py-3 text-sm text-slate-500">No boards yet.</li> : null}
          {boards.map((b) => {
            const member = b.board_members.some((m) => m.user_id === me.id);
            return (
              <li key={b.id}>
                <Link
                  href={`/boards/${b.id}`}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <span className="h-9 w-12 shrink-0 rounded" style={{ background: backgroundTileCss(b.background, b.background_upload) }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">
                      {b.title}
                      {b.archived_at ? <span className="ml-2 text-xs font-normal text-slate-500">archived</span> : null}
                    </div>
                    <div className="truncate text-sm text-slate-500">
                      owner {b.owner?.full_name ?? b.owner?.email ?? "?"} · {b.board_members.length} member
                      {b.board_members.length === 1 ? "" : "s"} · {b.cards[0]?.count ?? 0} card
                      {(b.cards[0]?.count ?? 0) === 1 ? "" : "s"}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      member
                        ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {member ? "member" : "view only"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
