import Link from "next/link";
import type { Profile } from "@/lib/auth";
import { SignOutButton } from "@/components/sign-out-button";
import { Avatar } from "@/components/avatar";
import { NotificationBell } from "@/components/notification-bell";
import { ThemeToggle } from "@/components/theme";

export function AppHeader({
  profile,
  translucent = false,
  children,
}: {
  profile: Profile;
  translucent?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header
      // relative z-20: header popovers (filter, activity, bell…) must paint above the board canvas
      className={`relative z-20 flex h-12 shrink-0 items-center gap-2 px-3 text-white ${
        translucent ? "bg-black/25 backdrop-blur-sm" : "bg-trello-dark"
      }`}
    >
      <Link href="/boards" className="rounded px-2 py-1 text-lg font-bold tracking-tight hover:bg-white/20">
        KanGbang
      </Link>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      {profile.role === "admin" ? (
        <Link href="/admin" className="rounded px-3 py-1.5 text-sm font-medium hover:bg-white/20">
          Admin
        </Link>
      ) : null}
      <ThemeToggle />
      <NotificationBell userId={profile.id} />
      <Avatar name={profile.full_name ?? profile.email} url={profile.avatar_url} size={28} />
      <SignOutButton className="whitespace-nowrap hover:bg-white/20" />
    </header>
  );
}
