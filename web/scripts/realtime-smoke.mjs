// Dev tool: a second "user" for realtime testing against the LOCAL Supabase stack.
// Usage (from web/): node scripts/realtime-smoke.mjs <boardId> <listId> [email] [password] [seconds]
// Signs in with a password user, joins the private board channel (+presence), logs every
// broadcast it receives, and makes a few writes so another browser can watch them arrive.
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

const [boardId, listId, email = "tester2@example.com", password = "tester2-pass-123", seconds = "20"] = process.argv.slice(2);
if (!boardId || !listId) {
  console.error("usage: node scripts/realtime-smoke.mjs <boardId> <listId> [email] [password] [seconds]");
  process.exit(1);
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(env.NEXT_PUBLIC_SUPABASE_URL)) {
  console.error("refusing to run against a non-local Supabase URL");
  process.exit(1);
}

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const { data: auth, error } = await supabase.auth.signInWithPassword({ email, password });
if (error) throw error;
const me = auth.user;
console.log("signed in as", me.email);
await supabase.realtime.setAuth();

const t0 = Date.now();
const log = (...a) => console.log(`[+${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

const channel = supabase
  .channel(`board:${boardId}`, { config: { private: true, presence: { key: me.id, enabled: true } } })
  .on("broadcast", { event: "*" }, ({ payload }) =>
    log("RECV", payload.operation, payload.table, payload.record?.title ?? payload.record?.body ?? payload.record?.id ?? payload.old_record?.id),
  )
  .on("presence", { event: "sync" }, () => log("PRESENCE", Object.values(channel.presenceState()).flat().map((p) => `${p.name}${p.card_id ? "@" + p.card_id.slice(0, 8) : ""}`).join(", ")))
  .subscribe(async (status, err) => {
    log("STATUS", status, err?.message ?? "");
    if (status !== "SUBSCRIBED") return;
    await channel.track({ user_id: me.id, name: "Second Tester", avatar_url: null, card_id: null });

    const id = crypto.randomUUID();
    const { error: e1 } = await supabase.from("cards").insert({ id, list_id: listId, title: "Live card from tester2", position: "zz" });
    log("WRITE insert card", e1?.message ?? "ok");
    await new Promise((r) => setTimeout(r, 2000));
    const { error: e2 } = await supabase.from("cards").update({ title: "Live card (renamed)" }).eq("id", id);
    log("WRITE rename card", e2?.message ?? "ok");
    await new Promise((r) => setTimeout(r, 2000));
    const { error: e3 } = await supabase.from("comments").insert({ card_id: id, body: "hello from tester2" });
    log("WRITE comment", e3?.message ?? "ok");
  });

// a board this user is NOT a member of must be rejected
const foreign = supabase
  .channel("board:00000000-0000-0000-0000-000000000000", { config: { private: true } })
  .subscribe((status, err) => log("FOREIGN board channel:", status, err?.message ?? ""));

setTimeout(async () => {
  await supabase.removeChannel(channel);
  await supabase.removeChannel(foreign);
  log("done");
  process.exit(0);
}, Number(seconds) * 1000);
