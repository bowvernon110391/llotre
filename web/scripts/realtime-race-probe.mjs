// Dev probe (LOCAL stack): tester2 waits for someone else's checklist_items update on <itemId>,
// then flips it back after delayMs. Tick the item in a browser as tester; the browser must show
// tester2's flip (regression test for the echo-hold bug in lib/pending.ts).
// Usage (from web/): node.exe scripts/realtime-race-probe.mjs <boardId> <itemId> [delayMs] [seconds]
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const [boardId, itemId, delay = "700", seconds = "20"] = process.argv.slice(2);
const a = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
await a.auth.signInWithPassword({ email: "tester2@example.com", password: "tester2-pass-123" });
await a.realtime.setAuth();
const t0 = Date.now();
const log = (...x) => console.log(`[+${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...x);
let mine = 0;
let flipped = false;

const ch = a
  .channel(`board:${boardId}`, { config: { private: true } })
  .on("broadcast", { event: "*" }, ({ payload }) => {
    if (payload.table !== "checklist_items" || payload.record?.id !== itemId) return;
    log("RECV", payload.record.completed);
    if (mine > 0) {
      mine--;
      return;
    }
    if (flipped) return;
    flipped = true;
    setTimeout(async () => {
      mine++;
      const v = !payload.record.completed;
      const { error } = await a.from("checklist_items").update({ completed: v }).eq("id", itemId);
      log("B WRITE completed=", v, error?.message ?? "ok");
    }, Number(delay));
  })
  .subscribe((status) => log("STATUS", status));
setTimeout(async () => {
  await a.removeChannel(ch);
  log("done");
  process.exit(0);
}, Number(seconds) * 1000);
