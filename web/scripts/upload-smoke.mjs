// Local-only: log in as tester via GoTrue password grant, upload + delete an attachment
// through the Next.js API, and print the response headers of a page.
// Usage: node.exe scripts/upload-smoke.mjs   (dev server on :3000, local Supabase running)
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const SB = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const APP = "http://localhost:3000";

const session = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: ANON, "content-type": "application/json" },
  body: JSON.stringify({ email: "tester@example.com", password: "tester-pass-123" }),
}).then((r) => r.json());
if (!session.access_token) throw new Error("login failed: " + JSON.stringify(session));

const cookie = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;

// any card visible to tester
const cards = await fetch(`${SB}/rest/v1/cards?select=id&limit=1`, {
  headers: { apikey: ANON, authorization: `Bearer ${session.access_token}` },
}).then((r) => r.json());
if (!cards[0]) throw new Error("tester has no cards");

const form = new FormData();
form.set("card_id", cards[0].id);
form.set("file", new Blob(["hello"], { type: "text/plain" }), "hello.txt");
const up = await fetch(`${APP}/api/attachments`, { method: "POST", body: form, headers: { cookie } });
const row = await up.json();
console.log("upload", up.status, row.id ?? row.error, "uploader ok:", row.uploader_id === session.user.id, "board_id:", !!row.board_id);

const acts = await fetch(`${SB}/rest/v1/activities?select=actor_id&type=eq.attachment_added&order=created_at.desc&limit=1`, {
  headers: { apikey: ANON, authorization: `Bearer ${session.access_token}` },
}).then((r) => r.json());
console.log("activity actor ok:", acts[0]?.actor_id === session.user.id);

if (row.id) {
  const del = await fetch(`${APP}/api/attachments/${row.id}`, { method: "DELETE", headers: { cookie } });
  console.log("delete", del.status);
}

// bogus card -> 404, not a DB error
const form2 = new FormData();
form2.set("card_id", "00000000-0000-0000-0000-000000000000");
form2.set("file", new Blob(["x"], { type: "text/plain" }), "x.txt");
const bad = await fetch(`${APP}/api/attachments`, { method: "POST", body: form2, headers: { cookie } });
console.log("bogus card", bad.status);

const page = await fetch(`${APP}/login`, { redirect: "manual" });
for (const h of ["x-frame-options", "content-security-policy", "referrer-policy", "x-powered-by", "strict-transport-security"]) {
  console.log(h + ":", page.headers.get(h));
}
