import Link from "next/link";
import type { Profile } from "@/lib/auth";
import { SignOutButton } from "@/components/sign-out-button";
import { Avatar } from "@/components/avatar";
import { NotificationBell } from "@/components/notification-bell";
import { ThemeToggle } from "@/components/theme";
import { LogoIcon } from "@/components/icons";
import { MobileMenu } from "@/components/mobile-menu";
import { ChatUser } from "@/components/chat/chat-dock";

export function AppHeader({
  profile,
  translucent = false,
  menu,
  children,
}: {
  profile: Profile;
  translucent?: boolean;
  /** Page-specific section of the mobile drawer. */
  menu?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header
      // relative z-20: header popovers (filter, activity, bell…) must paint above the board canvas
      className={`relative z-20 flex h-12 shrink-0 items-center gap-1 px-2 text-white md:gap-2 md:px-3 ${
        translucent ? "bg-black/25 backdrop-blur-sm group-data-[animating=true]/board:backdrop-blur-none" : "bg-trello-dark"
      }`}
    >
      <Link
        href="/boards"
        aria-label="Llotre: all boards"
        className="flex items-center gap-1.5 rounded px-2 py-1 text-lg font-bold tracking-tight hover:bg-white/20"
      >
        <LogoIcon className="h-5 w-5" />
        <span className={children ? "hidden md:inline" : ""}>Llotre</span>
      </Link>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      {profile.role === "admin" ? (
        <Link href="/admin" className="hidden rounded px-3 py-1.5 text-sm font-medium hover:bg-white/20 md:block">
          Admin
        </Link>
      ) : null}
      <ThemeToggle className="hidden md:block" />
      <NotificationBell userId={profile.id} />
      <div className="hidden items-center gap-2 md:flex">
        <Avatar name={profile.full_name ?? profile.email} url={profile.avatar_url} size={28} />
        <SignOutButton className="whitespace-nowrap hover:bg-white/20" />
      </div>
      <MobileMenu profile={profile}>{menu}</MobileMenu>
      <ChatUser id={profile.id} name={profile.full_name ?? profile.email} avatar_url={profile.avatar_url} />
    </header>
  );
}
