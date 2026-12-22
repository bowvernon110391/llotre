// Local-only: upload every background type through the Next.js API and check what gets rejected.
// Creates and deletes its own board.
// Usage: node.exe scripts/background-smoke.mjs   (dev server on :3000, local Supabase running)
import { readFileSync } from "node:fs";
import sharp from "sharp";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]),
);
const SB = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const APP = "http://localhost:3000";
let failed = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failed++;
  console.log(ok ? "OK  " : "FAIL", name, extra);
};

async function login(email, password) {
  const s = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  if (!s.access_token) throw new Error("login failed: " + JSON.stringify(s));
  return {
    id: s.user.id,
    cookie: `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(s)).toString("base64url")}`,
    rest: { apikey: ANON, authorization: `Bearer ${s.access_token}`, "content-type": "application/json" },
  };
}
const a = await login("tester@example.com", "tester-pass-123");
const b = await login("tester2@example.com", "tester2-pass-123");

const board = crypto.randomUUID();
const made = await fetch(`${SB}/rest/v1/boards`, {
  method: "POST",
  headers: a.rest,
  body: JSON.stringify({ id: board, title: "Background smoke", owner_id: a.id }),
});
check("create board", made.status === 201, made.status);

const upload = async (data, name, who = a) => {
  const form = new FormData();
  form.set("board_id", board);
  form.set("file", new Blob([data]), name);
  const r = await fetch(`${APP}/api/backgrounds`, { method: "POST", body: form, headers: { cookie: who.cookie } });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const get = (path, who = a) => fetch(`${APP}/api/backgrounds/${path}`, { headers: { cookie: who.cookie } });
const summary = async () =>
  (await fetch(`${SB}/rest/v1/boards?select=background_upload&id=eq.${board}`, { headers: a.rest }).then((r) => r.json()))[0]
    ?.background_upload;

const lottie = (over = {}) => ({
  v: "5.7.0", fr: 30, ip: 0, op: 60, w: 200, h: 200, assets: [],
  layers: [{
    ty: 4, ind: 1, ip: 0, op: 60, st: 0, sr: 1,
    ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [100, 100, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } },
    shapes: [
      { ty: "rc", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [80, 80] }, r: { a: 0, k: 0 } },
      { ty: "fl", c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 } },
    ],
  }],
  ...over,
});
const json = (o) => JSON.stringify(o);

try {
  const px = (w, h, background) => sharp({ create: { width: w, height: h, channels: 3, background } });
  const png = await px(3000, 2000, "#336699").png().toBuffer();
  const jpg = await px(800, 600, "#996633").jpeg().toBuffer();
  const frame = (c) => px(64, 64, c).png().toBuffer();
  const gif = await sharp([await frame("red"), await frame("blue")], { join: { animated: true } }).gif({ delay: [200, 200], loop: 0 }).toBuffer();

  const first = await upload(png, "a.png");
  check("png", first.status === 200 && first.body.animated === false, json(first.body));
  const full = await get(first.body.id);
  const meta = await sharp(Buffer.from(await full.arrayBuffer())).metadata();
  check("png resized to webp", meta.format === "webp" && meta.width === 2560, `${meta.format} ${meta.width}`);
  check("still", (await get(`${first.body.id}?still=1`)).headers.get("content-type") === "image/webp");
  check("non-member GET is 404", (await get(first.body.id, b)).status === 404);
  check("non-member upload is 404", (await upload(png, "a.png", b)).status === 404);

  check("jpg", (await upload(jpg, "a.jpg")).status === 200);
  check("replaced file is gone", (await get(first.body.id)).status === 404);

  const g = await upload(gif, "a.gif");
  check("gif is animated", g.status === 200 && g.body.animated === true, json(g.body));
  check("board summary follows", (await summary())?.id === g.body.id);

  const l = await upload(json(lottie()), "a.json");
  check("lottie", l.status === 200 && l.body.kind === "lottie", json(l.body));

  const bad = {
    "svg": "<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>",
    "text as png": "hello, not an image at all",
    "damaged png": png.subarray(0, 60),
    "other json": json({ hello: 1 }),
    "expression": json(lottie({ layers: [{ ...lottie().layers[0], ks: { r: { a: 0, k: 0, x: "var $bm_rt = 1;" } } }] })),
    "external image": json(lottie({ assets: [{ id: "i", w: 1, h: 1, u: "https://example.com/", p: "x.png" }] })),
    "external font": json(lottie({ fonts: { list: [{ fName: "x", fPath: "https://example.com/f.css" }] } })),
    "self-nesting": json(lottie({ assets: [{ id: "c", layers: [{ ty: 0, refId: "c" }] }], layers: [{ ty: 0, refId: "c" }] })),
    "layer bomb": json(lottie({
      assets: [0, 1, 2, 3].map((n) => ({ id: `c${n}`, layers: Array.from({ length: 10 }, () => (n === 3 ? { ty: 4 } : { ty: 0, refId: `c${n + 1}` })) })),
      layers: [{ ty: 0, refId: "c0" }],
    })),
  };
  for (const [name, data] of Object.entries(bad)) {
    const r = await upload(data, "x.json");
    check(`reject ${name}`, r.status === 415, `${r.status} ${r.body.error}`);
  }
  const big = await upload(Buffer.alloc(10 * 1024 * 1024 + 1), "big.png");
  check("reject >10 MB", big.status === 413, big.status);
  check("rejected files leave the background alone", (await summary())?.id === l.body.id);

  const del = (who) => fetch(`${APP}/api/backgrounds/${l.body.id}`, { method: "DELETE", headers: { cookie: who.cookie } });
  check("non-member delete is 404", (await del(b)).status === 404);
  check("delete", (await del(a)).status === 200);
  check("summary cleared", (await summary()) === null);
} finally {
  await fetch(`${SB}/rest/v1/boards?id=eq.${board}`, { method: "DELETE", headers: a.rest });
}
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
