/** User-facing text for a failed Supabase call (raw Postgres messages stay in the console). */
export function friendlyError(error: unknown): string {
  const e = (error ?? {}) as { message?: string; code?: string };
  switch (e.code) {
    case "23514": // check_violation
    case "22001": // string_data_right_truncation
      return "That value is too long or not allowed.";
    case "23505":
      return "That already exists.";
    case "23503":
      return "It was removed by someone else. Refresh the board.";
    case "42501":
      return "You don't have permission to do that.";
    case "PGRST301":
    case "PGRST303":
      return "Your session expired. Reload the page.";
  }
  const msg = e.message ?? "";
  if (/fetch|network|load failed/i.test(msg)) return "Network error. Check your connection.";
  return msg || "Unknown error";
}
