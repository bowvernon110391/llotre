import "server-only";
import sharp from "sharp";

/** Message is safe to show to the user. */
export class BadBackground extends Error {}

export type PreparedBackground = {
  kind: "image" | "lottie";
  animated: boolean;
  mime: string;
  ext: string;
  data: Buffer;
  /** First frame / smaller copy, used in grids and when motion is off. */
  still: Buffer | null;
};

/** Validate by content (never by the browser's mime type) and normalize. */
export async function prepareBackground(input: Buffer): Promise<PreparedBackground> {
  const format = sniffImage(input);
  if (format) return prepareImage(input, format);
  if (/^\uFEFF?\s*\{/.test(input.subarray(0, 64).toString("utf8"))) return prepareLottie(input);
  throw new BadBackground("Use a JPG, PNG, WebP, GIF or Lottie .json file.");
}

type ImageFormat = "jpeg" | "png" | "gif" | "webp";

function sniffImage(b: Buffer): ImageFormat | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.readUInt32BE(0) === 0x89504e47) return "png";
  if (b.toString("latin1", 0, 4) === "GIF8") return "gif";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

async function prepareImage(input: Buffer, format: ImageFormat): Promise<PreparedBackground> {
  const open = () => sharp(input, { limitInputPixels: 50_000_000 }); // first frame only
  try {
    const animated = ((await open().metadata()).pages ?? 1) > 1;
    const resized = (size: number, quality: number) =>
      open().rotate().resize(size, size, { fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer();
    const still = await resized(1280, 75);
    if (animated) return { kind: "image", animated, mime: `image/${format}`, ext: format, data: input, still };
    // re-encoding shrinks big photos and drops EXIF (GPS position)
    return { kind: "image", animated, mime: "image/webp", ext: "webp", data: await resized(2560, 82), still };
  } catch (e) {
    console.error("background image rejected", e);
    throw new BadBackground("That image is damaged or too large (max 50 megapixels).");
  }
}

// ---------------------------------------------------------------------------
// Lottie: every member's browser runs this file, so refuse anything that could
// load remote content, run code, or freeze the page.
// ---------------------------------------------------------------------------
const MAX_LAYERS = 1000;
const MAX_NODES = 1_000_000;
const MAX_REPEAT = 100;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const inRange = (v: unknown, min: number, max: number) => typeof v === "number" && v >= min && v <= max;

function prepareLottie(input: Buffer): PreparedBackground {
  let doc: unknown;
  try {
    doc = JSON.parse(input.toString("utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw new BadBackground("That file isn't valid JSON.");
  }
  if (!isObject(doc) || !Array.isArray(doc.layers) || !doc.layers.length || typeof doc.ip !== "number" || typeof doc.op !== "number") {
    throw new BadBackground("That JSON file isn't a Lottie animation.");
  }
  if (!inRange(doc.w, 1, 8192) || !inRange(doc.h, 1, 8192) || !inRange(doc.fr, 1, 120)) {
    throw new BadBackground("That animation has an unsupported size or frame rate.");
  }
  const seconds = (doc.op - doc.ip) / (doc.fr as number);
  if (!(seconds > 0 && seconds <= 300)) throw new BadBackground("That animation is too long (max 5 minutes).");

  checkNodes(doc);
  checkAssets(doc);
  if (countLayers(doc) > MAX_LAYERS) throw new BadBackground("That animation is too complex.");

  return { kind: "lottie", animated: true, mime: "application/json", ext: "json", data: Buffer.from(JSON.stringify(doc)), still: null };
}

function checkNodes(doc: Json) {
  const stack: unknown[] = [doc];
  let seen = 0;
  while (stack.length) {
    const node = stack.pop();
    if (typeof node !== "object" || node === null) continue;
    if (++seen > MAX_NODES) throw new BadBackground("That animation is too complex.");
    if (Array.isArray(node)) {
      for (const v of node) stack.push(v);
      continue;
    }
    const o = node as Json;
    // easing curves use numeric x; a string x is an After Effects expression
    if (typeof o.x === "string") {
      throw new BadBackground("That animation uses After Effects expressions, which aren't supported.");
    }
    if (o.ty === "rp" && maxNumber(o.c) > MAX_REPEAT) throw new BadBackground("That animation is too complex.");
    if (o.fPath) throw new BadBackground("That animation loads external fonts, which isn't allowed.");
    for (const v of Object.values(o)) stack.push(v);
  }
}

/** Largest value of a (possibly keyframed) numeric property. */
function maxNumber(prop: unknown): number {
  let max = 0;
  const stack: unknown[] = [isObject(prop) ? prop.k : prop];
  while (stack.length) {
    const v = stack.pop();
    if (typeof v === "number") max = Math.max(max, v);
    else if (Array.isArray(v)) for (const x of v) stack.push(x);
    else if (isObject(v)) stack.push(v.s, v.e);
  }
  return max;
}

function assetsOf(doc: Json): Json[] {
  return Array.isArray(doc.assets) ? doc.assets.filter(isObject) : [];
}

function checkAssets(doc: Json) {
  for (const a of assetsOf(doc)) {
    if (Array.isArray(a.layers)) continue; // precomposition
    if (a.p === undefined && a.u === undefined) continue;
    const embedded = typeof a.p === "string" && /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(a.p);
    if (!embedded || a.u) {
      throw new BadBackground("That animation links to separate image files. Export it with images embedded.");
    }
  }
}

/** Layers after expanding precompositions; refuses loops and "billion laughs" nesting. */
function countLayers(doc: Json): number {
  const comps = new Map<string, unknown[]>();
  for (const a of assetsOf(doc)) if (Array.isArray(a.layers)) comps.set(String(a.id), a.layers);
  const done = new Map<string, number>();
  const open = new Set<string>();

  const count = (layers: unknown[]): number => {
    let total = 0;
    for (const l of layers) {
      total += 1;
      const ref = isObject(l) && l.refId !== undefined ? String(l.refId) : null;
      const comp = ref === null ? undefined : comps.get(ref);
      if (ref !== null && comp) {
        if (open.has(ref) || open.size > 50) throw new BadBackground("That animation is too complex.");
        let n = done.get(ref);
        if (n === undefined) {
          open.add(ref);
          n = count(comp);
          open.delete(ref);
          done.set(ref, n);
        }
        total += n;
      }
      if (total > MAX_LAYERS) return total;
    }
    return total;
  };
  return count(doc.layers as unknown[]);
}
