"use client";

import { useSyncExternalStore } from "react";
import { useBoard } from "@/lib/store/board-store";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { toast } from "@/lib/toast";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** The device asks for less motion; this always wins over the account setting. */
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}

/** Account-wide "animate backgrounds" switch, for the board header and mobile drawer. */
export function useMotionSwitch() {
  const available = useBoard((s) => !!s.board.background_upload?.animated);
  const me = useBoard((s) => s.me);
  const on = useBoard((s) => s.animate);
  const setAnimate = useBoard((s) => s.setAnimate);
  const reduced = useReducedMotion();

  async function toggle() {
    setAnimate(!on);
    const { error } = await getSupabaseBrowser().from("profiles").update({ animate_backgrounds: !on }).eq("id", me);
    if (error) {
      setAnimate(on);
      toast(`Couldn't save that: ${friendlyError(error)}`, "error");
    }
  }

  const label = reduced
    ? "Animation is off because your device is set to reduce motion"
    : on
      ? "Pause background animation"
      : "Play background animation";
  return { available, on: on && !reduced, reduced, label, toggle };
}
