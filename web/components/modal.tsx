"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "@/components/icons";

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    // Popovers call preventDefault on Escape so only the innermost layer closes.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/50 p-0 sm:p-10"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal
        className={`relative min-h-full w-full bg-white p-5 shadow-xl dark:bg-slate-900 sm:min-h-0 sm:rounded-lg ${
          wide ? "sm:max-w-3xl" : "sm:max-w-sm"
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          {title ? <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h2> : <span />}
          <button aria-label="Close" onClick={onClose} className="relative z-10 rounded-full bg-white/80 p-1.5 hover:bg-slate-100 dark:bg-slate-900/80 dark:hover:bg-slate-800">
            <XIcon />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
