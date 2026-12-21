"use client";

import type { Patch } from "@/lib/types";

/**
 * Echo suppression for optimistic writes.
 *
 * While a local write to a row is in flight (plus a short grace period for the
 * realtime echo to arrive), remote patches for that row are held back instead of
 * applied — otherwise an older echo could briefly overwrite a newer optimistic
 * state (e.g. two quick drags of the same card). When the row settles, the last
 * held patch (the latest committed server state, since broadcasts arrive in commit
 * order) is applied, so concurrent edits by others are never lost.
 */
const GRACE_MS = 1500;

const inflight = new Map<string, number>();
const held = new Map<string, Patch>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let flush: ((p: Patch) => void) | null = null;

export function setPendingFlush(fn: ((p: Patch) => void) | null) {
  flush = fn;
}

export function beginWrite(keys: string[]) {
  for (const k of keys) {
    inflight.set(k, (inflight.get(k) ?? 0) + 1);
    const t = timers.get(k);
    if (t) {
      clearTimeout(t);
      timers.delete(k);
    }
  }
}

export function endWrite(keys: string[]) {
  for (const k of keys) {
    const n = (inflight.get(k) ?? 1) - 1;
    if (n > 0) {
      inflight.set(k, n);
      continue;
    }
    // Last write for this row is done: it is no longer in flight, only in its grace period
    // (the timer). Leaving the count at 1 here made the row "pending" forever, so every
    // later remote patch for it was held and never applied.
    inflight.delete(k);
    const prev = timers.get(k);
    if (prev) clearTimeout(prev);
    timers.set(
      k,
      setTimeout(() => {
        timers.delete(k);
        if ((inflight.get(k) ?? 0) > 0) return; // a new write started meanwhile; it will settle later
        const p = held.get(k);
        held.delete(k);
        if (p && flush) flush(p);
      }, GRACE_MS),
    );
  }
}

/** Returns true if the remote patch was held (caller must not apply it now). */
export function holdIfPending(key: string | null, p: Patch): boolean {
  if (!key) return false;
  if ((inflight.get(key) ?? 0) > 0 || timers.has(key)) {
    held.set(key, p);
    return true;
  }
  return false;
}
