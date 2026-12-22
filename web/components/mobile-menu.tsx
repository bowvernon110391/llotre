"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Profile } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { BackIcon, MenuIcon, UserIcon, XIcon } from "@/components/icons";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeMenuItem } from "@/components/theme";

type View = { id: string; title: string };
type MobileMenuContext = { view: View | null; openView: (v: View) => void; close: () => void };

const Ctx = createContext<MobileMenuContext | null>(null);

/** For page-specific content inside the drawer: open a sub-view, or close the drawer. */
export function useMobileMenu() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useMobileMenu outside MobileMenu");
  return ctx;
}

export const menuRow =
  "flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800";
export const menuHeading = "px-3 pb-1 pt-3 text-xs font-semibold text-slate-500";

/** Hamburger + right-hand drawer, below md only. `children` = page-specific section. */
export function MobileMenu({ profile, children }: { profile: Profile; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View | null>(null);
  const close = useCallback(() => {
    setOpen(false);
    setView(null);
  }, []);
  const ctx = useMemo(() => ({ view, openView: setView, close }), [view, close]);

  return (
    <div className="md:hidden">
      <button
        aria-label="Menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="rounded p-1.5 hover:bg-white/20"
      >
        <MenuIcon className="h-5 w-5" />
      </button>
      {open ? (
        <Ctx.Provider value={ctx}>
          <Drawer title={view?.title ?? "Menu"} onBack={view ? () => setView(null) : undefined} onClose={close}>
            {view ? null : (
              <div className="flex items-center gap-3 px-3 py-2">
                <Avatar name={profile.full_name ?? profile.email} url={profile.avatar_url} size={36} />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{profile.full_name ?? profile.email}</div>
                  <div className="truncate text-xs text-slate-500">{profile.email}</div>
                </div>
              </div>
            )}
            {children}
            {view ? null : (
              <div className="mt-2 border-t border-slate-200 dark:border-slate-700">
                <div className={menuHeading}>App</div>
                {profile.role === "admin" ? (
                  <Link href="/admin" onClick={close} className={menuRow}>
                    <UserIcon />
                    Admin
                  </Link>
                ) : null}
                <ThemeMenuItem className={menuRow} />
                <SignOutButton className="w-full py-2.5 text-left text-red-600 dark:text-red-400 dark:hover:bg-white/10" />
              </div>
            )}
          </Drawer>
        </Ctx.Provider>
      ) : null}
    </div>
  );
}

function Drawer({
  title,
  onBack,
  onClose,
  children,
}: {
  title: string;
  onBack?: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) return onClose();
      if (e.key !== "Tab" || !panel.current) return;
      // keep keyboard focus inside the drawer
      const items = panel.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input, select");
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (e.shiftKey && (current === first || current === panel.current)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Portal: the translucent header's backdrop-filter would otherwise trap `fixed`.
  return createPortal(
    <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal
        aria-label={title}
        tabIndex={-1}
        className="drawer-in absolute inset-y-0 right-0 flex w-80 max-w-[85vw] flex-col bg-white text-slate-800 shadow-xl outline-none dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 px-2 dark:border-slate-700">
          {onBack ? (
            <button aria-label="Back" onClick={onBack} className="rounded p-2 hover:bg-slate-100 dark:hover:bg-slate-800">
              <BackIcon />
            </button>
          ) : null}
          <h2 className="flex-1 truncate px-1 text-sm font-semibold">{title}</h2>
          <button aria-label="Close menu" onClick={onClose} className="rounded p-2 hover:bg-slate-100 dark:hover:bg-slate-800">
            <XIcon />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
