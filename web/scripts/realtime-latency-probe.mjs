// Measures DB write -> browser delivery time of Realtime broadcasts on PRODUCTION.
// Usage (from web/): LLOTRE_ANON_KEY=... node scripts/realtime-latency-probe.mjs [url] [sshHost]
//
// Touches no app tables: psql (over ssh) calls realtime.send() on a random PUBLIC topic, the
// same function and delivery path the app's triggers use. Only channel authorization (done once,
// at join) is skipped. Test rows land in realtime.messages, which Realtime prunes by itself.
// Clocks: the server/laptop offset is estimated from the fastest of several psql round trips.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

const [url = "https://proyek.bullsh.id", sshHost = "bullshid"] = process.argv.slice(2);
const key = process.env.LLOTRE_ANON_KEY;
if (!key) {
  console.error("set LLOTRE_ANON_KEY (the public anon key)");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const topic = `latency-probe-${crypto.randomUUID()}`;

const psql = spawn("ssh", [sshHost, "docker exec -i supabase-db psql -U postgres -At -q -v ON_ERROR_STOP=1"]);
psql.stderr.on("data", (d) => console.error("psql:", String(d).trim()));
const waiting = [];
createInterface({ input: psql.stdout }).on("line", (line) => waiting.shift()?.(line));
const query = (sql) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("psql timeout")), 20_000);
    waiting.push((line) => (clearTimeout(t), resolve(line)));
    psql.stdin.write(sql + "\n");
  });

async function clockOffset() {
  let best = { rtt: Infinity, offset: 0 };
  for (let i = 0; i < 12; i++) {
    const a = Date.now();
    const server = Number(await query("select extract(epoch from clock_timestamp()) * 1000;"));
    const b = Date.now();
    if (b - a < best.rtt) best = { rtt: b - a, offset: server - (a + b) / 2 };
  }
  return best;
}

const got = new Map(); // n -> { sentAt (server ms), recvAt (local ms) }
let nextId = 0;
async function send() {
  const n = nextId++;
  await query(
    `select 'sent' from realtime.send(jsonb_build_object('n', ${n}, 'at', extract(epoch from clock_timestamp()) * 1000), 'probe', '${topic}', false);`,
  );
  return n;
}

function report(name, ids, offset) {
  const ms = ids
    .filter((n) => got.has(n))
    .map((n) => got.get(n).recvAt - (got.get(n).sentAt - offset))
    .sort((a, b) => a - b);
  const pick = (p) => Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * p))]);
  if (!ms.length) return console.log(`${name}: 0/${ids.length} received`);
  console.log(
    `${name}: ${ms.length}/${ids.length} received | min ${pick(0)} | median ${pick(0.5)} | p95 ${pick(0.95)} | max ${pick(1)} ms`,
  );
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
let code = 0;
try {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("could not join the channel in 20 s")), 20_000);
    supabase
      .channel(topic)
      .on("broadcast", { event: "*" }, ({ payload }) => got.set(payload.n, { sentAt: Number(payload.at), recvAt: Date.now() }))
      .subscribe((status, err) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(t);
          resolve();
        } else console.log("channel:", status, err?.message ?? "");
      });
  });

  const before = await clockOffset();
  console.log(`psql round trip ${before.rtt} ms (offset uncertainty up to ±${Math.round(before.rtt / 2)} ms)`);

  const steady = [];
  for (let i = 0; i < 40; i++) {
    steady.push(await send());
    await sleep(700);
  }
  const burst = await Promise.all(Array.from({ length: 20 }, send));
  await sleep(5000);
  const idle = [];
  for (let i = 0; i < 4; i++) {
    await sleep(20_000);
    idle.push(await send());
  }
  await sleep(8000);

  const after = await clockOffset();
  console.log(`clock drift during the run: ${Math.round(after.offset - before.offset)} ms`);
  report("steady (every 0.7 s)", steady, before.offset);
  report("burst of 20", burst, before.offset);
  report("after 20 s idle", idle, after.offset);
} catch (e) {
  console.error("FAILED:", e.message);
  code = 1;
}
await supabase.removeAllChannels();
psql.stdin.end();
process.exit(code);
