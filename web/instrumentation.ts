/**
 * Server start: remove files whose rows are gone (chat retention, unsent chat uploads, deleted
 * boards) once an hour. Uploads and deletes also sweep, but retention runs inside Postgres.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { sweepAllDeletedFiles } = await import("@/lib/attachments");
  const run = () => void sweepAllDeletedFiles().catch((e) => console.error("file sweep failed", e));
  setTimeout(run, 60_000).unref();
  setInterval(run, 60 * 60_000).unref();
}
