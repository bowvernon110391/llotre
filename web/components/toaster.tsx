"use client";

import { useToasts } from "@/lib/toast";

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 flex-col gap-2">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={`pointer-events-auto rounded-md px-4 py-2 text-sm text-white shadow-lg ${
            t.kind === "error" ? "bg-red-600" : "bg-slate-800"
          }`}
        >
          {t.message}
        </button>
      ))}
    </div>
  );
}
