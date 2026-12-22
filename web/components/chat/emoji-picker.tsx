"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { touchKeyboard } from "./chat-input";

/** Full emoji picker (emoji-mart), loaded on first use. Data is bundled: nothing is fetched from a CDN. */
export function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const { resolvedTheme } = useTheme();
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  });

  useEffect(() => {
    let off = false;
    const host = box.current;
    void Promise.all([import("emoji-mart"), import("@emoji-mart/data")])
      .then(([{ Picker }, { default: data }]) => {
        if (off || !host) return;
        const el = new Picker({
          data,
          theme: resolvedTheme === "dark" ? "dark" : "light",
          set: "native",
          autoFocus: !touchKeyboard(), // type to search right away
          previewPosition: "none",
          skinTonePosition: "search",
          dynamicWidth: true,
          maxFrequentRows: 2,
          onEmojiSelect: (e: { native?: string }) => e.native && pick.current(e.native),
        }) as unknown as HTMLElement;
        el.style.width = "100%";
        el.style.height = "100%";
        host.replaceChildren(el);
        setState("ready");
      })
      .catch(() => !off && setState("error"));
    return () => {
      off = true;
      host?.replaceChildren();
    };
  }, [resolvedTheme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-end bg-black/30 p-2" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Pick an emoji" className="relative h-80 max-h-full overflow-hidden rounded-lg bg-white shadow-xl dark:bg-slate-800">
        {state !== "ready" ? (
          <p className="absolute inset-0 grid place-items-center text-sm text-slate-500">
            {state === "loading" ? "Loading emoji…" : "Could not load the emoji picker."}
          </p>
        ) : null}
        <div ref={box} className="h-full" />
      </div>
    </div>
  );
}
