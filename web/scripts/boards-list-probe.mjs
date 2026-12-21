// Dev probe (LOCAL stack) for the live /boards list. As tester2, after `wait` seconds:
// creates a board, invites tester via share link join, renames it, then deletes it.
// Watch /boards in a browser signed in as tester.
// Usage (from web/): node.exe scripts/boards-list-probe.mjs [waitSeconds]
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
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(env.NEXT_PUBLIC_SUPABASE_URL)) {
  console.error("refusing to run against a non-local Supabase URL");
  process.exit(1);
}
const [wait = "3"] = process.argv.slice(2);
const mk = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const owner = mk();
const joiner = mk();
await owner.auth.signInWithPassword({ email: "tester2@example.com", password: "tester2-pass-123" });
await joiner.auth.signInWithPassword({ email: "tester@example.com", password: "tester-pass-123" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

await sleep(Number(wait) * 1000);
const id = crypto.randomUUID();
const { data: me } = await owner.auth.getUser();
log("create board", (await owner.from("boards").insert({ id, title: "Probe board", owner_id: me.user.id })).error?.message ?? "ok");
const { data: token, error: e1 } = await owner.rpc("rotate_share_link", { p_board: id, p_hours: 1, p_max_uses: null });
log("share link", e1?.message ?? "ok");
// joining happens as tester (the browser user), from another "device"
log("join", (await joiner.rpc("join_board_by_link", { p_token: token })).error?.message ?? "ok");
await sleep(3000);
log("rename", (await owner.from("boards").update({ title: "Probe board renamed" }).eq("id", id)).error?.message ?? "ok");
await sleep(3000);
log("delete", (await owner.from("boards").delete().eq("id", id)).error?.message ?? "ok");
process.exit(0);
