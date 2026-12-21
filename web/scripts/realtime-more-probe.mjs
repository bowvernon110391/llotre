// Dev probe (LOCAL stack) for migration 000017 live sync. As tester2, after `wait` seconds:
// creates a card (-> activity feed), renames tester2's profile (-> member names), then restores.
// Watch a browser signed in as tester on the same board.
// Usage (from web/): node.exe scripts/realtime-more-probe.mjs <boardId> [waitSeconds]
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
const [boardId, wait = "3"] = process.argv.slice(2);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { data: auth } = await sb.auth.signInWithPassword({ email: "tester2@example.com", password: "tester2-pass-123" });
const me = auth.user.id;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

await sleep(Number(wait) * 1000);
const { data: list } = await sb.from("lists").select("id").eq("board_id", boardId).is("archived_at", null).limit(1).single();
const id = crypto.randomUUID();
log("insert card", (await sb.from("cards").insert({ id, list_id: list.id, title: "Probe card", position: "zzz" })).error?.message ?? "ok");
await sleep(2000);
const { data: prof } = await sb.from("profiles").select("full_name").eq("id", me).single();
log("rename profile", (await sb.from("profiles").update({ full_name: "Probe Rename" }).eq("id", me)).error?.message ?? "ok");
await sleep(4000);
log("restore profile", (await sb.from("profiles").update({ full_name: prof.full_name }).eq("id", me)).error?.message ?? "ok");
log("delete card", (await sb.from("cards").delete().eq("id", id)).error?.message ?? "ok");
process.exit(0);
