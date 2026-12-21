"use client";

import { useBoard } from "@/lib/store/board-store";
import { backgroundCss } from "@/lib/backgrounds";

/** Full-height board frame; background follows the store so remote changes apply live. */
export function BoardShell({ children }: { children: React.ReactNode }) {
  const background = useBoard((s) => s.board.background);
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ background: backgroundCss(background) }}>
      {children}
    </div>
  );
}
