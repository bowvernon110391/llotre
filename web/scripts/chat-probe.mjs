// Two-user chat test against the LOCAL stack + dev server (http://localhost:3000).
// Usage (from web/): node scripts/chat-probe.mjs
// Creates a temporary board (tester = owner, tester2 = member) and deletes it at the end.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]),
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_)) {
  console.error("refusing to run against a non-local Supabase URL");
  process.exit(1);
}
const APP = "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (what, cond, extra = "") => {
  if (!cond) failed++;
  console.log(cond ? "ok  " : "FAIL", what, extra);
};
async function until(fn, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (fn()) return Date.now() - t0;
    await sleep(20);
  }
  return null;
}

async function login(email, password) {
  const sb = createClient(URL_, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await sb.realtime.setAuth(data.session.access_token);
  const cookie = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(data.session)).toString("base64url")}`;
  return { sb, id: data.user.id, cookie };
}
const rpc = async (u, fn, args) => {
  const { data, error } = await u.sb.rpc(fn, args);
  return error ? { error } : { data };
};
const join = (u, topic, on) =>
  new Promise((resolve) => {
    const ch = u.sb
      .channel(topic, { config: { private: true, presence: { key: crypto.randomUUID(), enabled: true } } })
      .on("broadcast", { event: "*" }, ({ payload }) => on(payload))
      .on("presence", { event: "sync" }, () => (ch.typing = Object.values(ch.presenceState()).flat().map((p) => p.user_id)))
      .subscribe((s) => s !== "CLOSED" && resolve({ ch, status: s }));
  });

const a = await login("tester@example.com", "tester-pass-123");
const b = await login("tester2@example.com", "tester2-pass-123");
const board = crypto.randomUUID();
{
  const { error } = await a.sb.from("boards").insert({ id: board, title: "Chat probe (temporary)" });
  if (error) throw error;
}
try {
  ok("non-member cannot join the channel", (await join(b, `chat:${board}`, () => {})).status !== "SUBSCRIBED");
  await b.sb.removeAllChannels();
  const inv = await a.sb.from("board_invites").insert({ board_id: board, email: "tester2@example.com" });
  if (inv.error) throw inv.error;

  const room = [];
  const signals = [];
  const jb = await join(b, `chat:${board}`, (m) => room.push(m));
  const ja = await join(a, `chat:${board}`, () => {});
  await join(b, `user:${b.id}`, (m) => m.table === "chat_rooms" && signals.push(m));
  ok("both joined", jb.status === "SUBSCRIBED" && ja.status === "SUBSCRIBED");

  const id = crypto.randomUUID();
  const send = (u, args) => rpc(u, "chat_send", { p_id: crypto.randomUUID(), p_board: board, p_body: "x", ...args });
  await send(a, { p_id: id, p_body: "hello **there**" });
  const ms = await until(() => room.some((m) => m.operation === "INSERT" && m.record?.id === id));
  ok("message arrives live", ms !== null, `(${ms} ms after the save returned)`);
  ok("badge signal arrives", (await until(() => signals.length > 0)) !== null);

  await rpc(b, "chat_react", { p_id: id, p_emoji: "🎉", p_on: true });
  ok("reaction arrives", (await until(() => room.some((m) => m.record?.reactions?.[0]?.emoji === "🎉"))) !== null);
  await rpc(a, "chat_edit", { p_id: id, p_body: "edited" });
  ok("edit arrives", (await until(() => room.some((m) => m.record?.body === "edited" && m.record.rev === 3))) !== null);

  await ja.ch.track({ user_id: a.id, name: "Tester" });
  ok("typing shows", (await until(() => jb.ch.typing?.includes(a.id))) !== null);
  await ja.ch.untrack();
  ok("typing clears", (await until(() => !jb.ch.typing?.includes(a.id))) !== null);

  // files
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
  const upload = async (u, bytes, name, type) => {
    const form = new FormData();
    form.set("board_id", board);
    form.set("file", new File([bytes], name, { type }));
    const r = await fetch(`${APP}/api/chat/files`, { method: "POST", body: form, headers: { cookie: u.cookie } });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const get = (u, fid) => fetch(`${APP}/api/chat/files/${fid}`, { headers: u ? { cookie: u.cookie } : {}, redirect: "manual" });
  const up = await upload(b, gif, "cat.gif", "image/gif");
  ok("upload", up.status === 200 && up.json.width === 1, JSON.stringify(up));
  ok("unsent file hidden from others", (await get(a, up.json?.id)).status === 404);
  ok("disallowed type", (await upload(b, Buffer.from("<svg/>"), "x.svg", "image/svg+xml")).status === 415);
  ok("over 10 MB", (await upload(b, Buffer.alloc(10 * 1024 * 1024 + 1), "big.gif", "image/gif")).status === 413);
  ok("signed out", (await get(null, up.json?.id)).status === 404);
  const withFile = await send(b, { p_body: "", p_files: [up.json?.id] });
  ok("send with file", withFile.data?.files?.length === 1, withFile.error?.message);
  const got = await get(a, up.json?.id);
  ok("others can open it", got.status === 200 && got.headers.get("content-type") === "image/gif" && got.headers.get("x-content-type-options") === "nosniff");

  // missed while offline: history from the last known message closes the gap
  await b.sb.removeChannel(jb.ch);
  const missed = await send(a, { p_body: "while you were away" });
  const catchUp = await rpc(b, "chat_history", { p_board: board, p_from: withFile.data.seq });
  ok("catch-up after reconnect", catchUp.data?.messages.some((m) => m.id === missed.data.id));

  ok("member cannot clear", !!(await rpc(b, "chat_clear", { p_board: board })).error);
  ok("owner clears", (await rpc(a, "chat_clear", { p_board: board })).data === 3);
  ok("cleared file is gone", (await get(a, up.json?.id)).status === 404);

  await a.sb.from("board_members").delete().eq("board_id", board).eq("user_id", b.id);
  ok("removed member cannot send", !!(await send(b, {})).error);
  await b.sb.removeAllChannels();
  ok("removed member cannot rejoin", (await join(b, `chat:${board}`, () => {})).status !== "SUBSCRIBED");
} catch (e) {
  failed++;
  console.error("FAIL", e);
}
await a.sb.from("boards").delete().eq("id", board);
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
