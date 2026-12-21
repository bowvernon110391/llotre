import { requireAdmin } from "@/lib/auth";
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
      </main>
    </div>
  );
}
