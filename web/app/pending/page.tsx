import { redirect } from "next/navigation";
import { getProfile } from "@/lib/auth";
import { SignOutButton } from "@/components/sign-out-button";
import { ApprovalWatcher } from "./approval-watcher";

export default async function PendingPage() {
  const profile = await getProfile();
  if (!profile) redirect("/login");

  const rejected = profile.status === "rejected";
  return (
    <main className="flex flex-1 items-center justify-center bg-slate-100 p-6 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-xl bg-white p-8 text-center shadow dark:bg-slate-900">
        <h1 className="text-xl font-semibold">
          {rejected ? "Access denied" : "Your account is awaiting admin approval"}
        </h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
          Signed in as <span className="font-medium">{profile.email}</span>.{" "}
          {rejected
            ? "An admin has declined this account."
            : "You'll be let in automatically once an admin approves you."}
        </p>
        {/* DB says approved but the JWT is stale -> refresh session and continue */}
        <ApprovalWatcher approved={profile.status === "approved"} />
        <div className="mt-6 flex justify-center">
          <SignOutButton className="text-slate-700 dark:text-slate-300" />
        </div>
      </div>
    </main>
  );
}
