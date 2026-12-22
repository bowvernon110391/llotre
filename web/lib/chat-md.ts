/**
 * Block layer for chat messages on top of lib/inline-md.ts:
 *   ``` code blocks ```,  > quotes,  - / * / 1. lists,  everything else = lines with inline markdown.
 * Outside images are never embedded: ![alt](url) is turned into a normal link.
 */
import { parseInline, type MdNode } from "@/lib/inline-md";

export type Block =
  | { t: "code"; v: string }
  | { t: "p" | "quote"; lines: MdNode[][] }
  | { t: "ul" | "ol"; start: number; items: MdNode[][] };

const IMAGE = /(`[^`]*`)|!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;
const inline = (s: string) =>
  parseInline(s.replace(IMAGE, (_m, code: string | undefined, alt: string, url: string) => code ?? (alt ? `[${alt}](${url})` : url)));

const FENCE = /^\s*```/;
const QUOTE = /^\s*>\s?(.*)$/;
const UL = /^\s*[-*]\s+(.+)$/;
const OL = /^\s*(\d{1,4})[.)]\s+(.+)$/;

export function parseChat(src: string): Block[] {
  const out: Block[] = [];
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prev = out.at(-1);

    if (FENCE.test(line)) {
      const one = /^\s*```(.+?)```\s*$/.exec(line); // ```code``` on one line
      if (one) {
        out.push({ t: "code", v: one[1] });
        continue;
      }
      const end = lines.findIndex((l, j) => j > i && FENCE.test(l));
      if (end > 0) {
        out.push({ t: "code", v: lines.slice(i + 1, end).join("\n") });
        i = end;
        continue;
      }
    }
    let m: RegExpExecArray | null;
    if ((m = QUOTE.exec(line))) {
      if (prev?.t === "quote") prev.lines.push(inline(m[1]));
      else out.push({ t: "quote", lines: [inline(m[1])] });
    } else if ((m = UL.exec(line))) {
      if (prev?.t === "ul") prev.items.push(inline(m[1]));
      else out.push({ t: "ul", start: 1, items: [inline(m[1])] });
    } else if ((m = OL.exec(line))) {
      if (prev?.t === "ol") prev.items.push(inline(m[2]));
      else out.push({ t: "ol", start: Number(m[1]), items: [inline(m[2])] });
    } else if (prev?.t === "p") prev.lines.push(inline(line));
    else if (line.trim()) out.push({ t: "p", lines: [inline(line)] });
  }
  return out;
}
