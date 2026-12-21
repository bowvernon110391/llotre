"use client";

/** Card modal is driven by `?card=<id>` via native history (Next syncs useSearchParams). */
export function openCard(id: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("card", id);
  window.history.pushState(null, "", url);
}

export function closeCard() {
  const url = new URL(window.location.href);
  url.searchParams.delete("card");
  window.history.pushState(null, "", url);
}

/** Timestamp of the last drag end, so the click that follows a drop doesn't open the card. */
export const dragClock = { lastEnd: 0 };

export function markDragEnd() {
  dragClock.lastEnd = Date.now();
}
