"use client";

import { useEffect } from "react";
import { useBoard } from "@/lib/store/board-store";
import { useChat } from "@/lib/store/chat-store";
import { BoardBackground } from "./board-background";
import { useReducedMotion } from "./use-motion";

/** Full-height board frame; background follows the store so remote changes apply live. */
export function BoardShell({ children }: { children: React.ReactNode }) {
  const background = useBoard((s) => s.board.background);
  const upload = useBoard((s) => s.board.background_upload);
  const dim = useBoard((s) => s.board.background_dim);
  const animate = useBoard((s) => s.animate);
  const dragging = useBoard((s) => s.dragging);
  const motion = !useReducedMotion() && animate;
  // the floating chat button gets out of the way during a drag
  useEffect(() => {
    useChat.setState({ dragging });
    return () => useChat.setState({ dragging: false });
  }, [dragging]);
  return (
    // data-animating: the header drops its backdrop blur, which would re-render every frame
    <div
      data-animating={motion && !!upload?.animated}
      className="group/board relative isolate flex h-dvh flex-col overflow-hidden"
    >
      <div className="absolute inset-0 -z-10">
        <BoardBackground background={background} upload={upload} dim={dim} motion={motion} paused={dragging} />
      </div>
      {children}
    </div>
  );
}
