/** Only allow same-site relative paths as post-login redirect targets (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/boards") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (next.startsWith("/login") || next.startsWith("/auth/")) return fallback;
  return next;
}
