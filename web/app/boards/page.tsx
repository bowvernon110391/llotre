import Link from "next/link";
import { requireApproved } from "@/lib/auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { SignOutButton } from "@/components/sign-out-button";

// Phase 0 placeholder: proves auth + RLS end to end. Full board grid comes in Phase 1.
export default async function BoardsPage() {
  const profile = await requireApproved();
  const supabase = await getSupabaseServer();
  const { data: boards } = await supabase
    .from("boards")
    .select("id, title, background")
    .is("archived_at", null)
    .order("created_at");

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center justify-between bg-trello px-4 py-2 text-white">
        <span className="text-lg font-bold">KanGbang</span>
        <div className="flex items-center gap-3 text-sm">
          {profile.role === "admin" ? (
            <Link href="/admin" className="rounded px-3 py-1.5 hover:bg-black/10">Admin</Link>
          ) : null}
          <span className="hidden sm:inline">{profile.full_name ?? profile.email}</span>
          <SignOutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl p-6">
        <h2 className="text-lg font-semibold">Your boards</h2>
        {boards?.length ? (
          <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {boards.map((b) => (
              <li key={b.id} className="h-24 rounded-md bg-trello p-3 font-semibold text-white">
                {b.title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No boards yet.</p>
        )}
      </main>
    </div>
  );
}
