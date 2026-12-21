import { generateKeyBetween } from "fractional-indexing";

/** Bytewise compare (matches Postgres `collate "C"`); ties broken by id. */
export function byPosition<T extends { position: string; id: string }>(a: T, b: T) {
  if (a.position < b.position) return -1;
  if (a.position > b.position) return 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Key strictly between `before` and `after` (either may be null/undefined = open end). */
export function keyBetween(before?: string | null, after?: string | null): string {
  const a = before ?? null;
  const b = after ?? null;
  if (a !== null && b !== null && a >= b) {
    // Equal/inverted neighbours (concurrent inserts): place right after `a`.
    return generateKeyBetween(a, null);
  }
  return generateKeyBetween(a, b);
}

/** Key for inserting at `index` into an already-sorted array (item being moved excluded). */
export function keyAtIndex(sorted: { position: string }[], index: number): string {
  return keyBetween(sorted[index - 1]?.position, sorted[index]?.position);
}
