"use client";

import { useEffect, useRef } from "react";
import { stopDrag } from "@/lib/stop-drag";

/**
 * For popovers opened from the header: below md they span the header's width instead of
 * hanging off their button. The wrapper must be `md:relative` (not `relative`).
 */
export const headerPopover = "header-popover max-md:inset-x-2 max-md:w-auto max-md:max-w-none";

/** Minimal anchored popover: closes on outside click / Escape. Parent controls `open`. */
export function Popover({
  open,
  onClose,
  children,
  className = "",
  align = "left",
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  align?: "left" | "right";
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // tells an enclosing Modal not to close too
      onClose();
    };
    // defer so the click that opened it doesn't close it
    const t = setTimeout(() => window.addEventListener("pointerdown", onDown), 0);
    window.addEventListener("keydown", onKey, { capture: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, { capture: true });
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      ref={ref}
      {...stopDrag}
      className={`absolute top-full z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 ${
        align === "right" ? "right-0" : "left-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}
