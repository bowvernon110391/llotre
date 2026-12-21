/**
 * Tiny inline-markdown subset for one-line texts (checklist items):
 *   **bold** __bold__  *italic* _italic_  ~~strike~~  `code`  [text](url)  bare https:// URLs
 *   @[Name](uuid) mentions
 * Produces a plain tree (rendered as React elements — never HTML, so no XSS).
 * Only http(s)/mailto links; anything else stays literal text. `\*` escapes.
 */
export type MdNode =
  | string
  | { t: "b" | "i" | "s"; c: MdNode[] }
  | { t: "code"; v: string }
  | { t: "a"; href: string; c: MdNode[] }
  | { t: "mention"; name: string; id: string };

const MENTION = /@\[([^\]]*)\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/y;
const CODE = /`([^`]+)`/y;
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/y;
const BOLD = [/\*\*(?=\S)(.+?)\*\*/y, /__(?=\S)(.+?)__(?![A-Za-z0-9])/y];
const STRIKE = /~~(?=\S)(.+?)~~/y;
const ITALIC = [/\*(?=[^\s*])(.+?)\*/y, /_(?=[^\s_])(.+?)_(?![A-Za-z0-9])/y];
const URL_RE = /https?:\/\/[^\s<>]*[^\s<>.,:;"')\]!?*_~]/y;
const ESCAPABLE = new Set(["\\", "*", "_", "~", "`", "[", "]", "(", ")", "@"]);

export function safeHref(href: string): string | null {
  return /^(https?:\/\/|mailto:)/i.test(href) ? href : null;
}

const wordChar = (ch: string | undefined) => !!ch && /[A-Za-z0-9]/.test(ch);

function at(re: RegExp, s: string, i: number) {
  re.lastIndex = i;
  return re.exec(s);
}

export function parseInline(src: string, depth = 0, inLink = false): MdNode[] {
  const out: MdNode[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push(buf);
    buf = "";
  };
  const inner = (s: string, link = inLink) => (depth > 4 ? [s] : parseInline(s, depth + 1, link));

  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const prev = src[i - 1];
    let m: RegExpExecArray | null;

    if (ch === "\\" && ESCAPABLE.has(src[i + 1])) {
      buf += src[i + 1];
      i += 2;
      continue;
    }
    if (ch === "@" && (m = at(MENTION, src, i))) {
      flush();
      out.push({ t: "mention", name: m[1], id: m[2] });
      i += m[0].length;
      continue;
    }
    if (ch === "`" && (m = at(CODE, src, i))) {
      flush();
      out.push({ t: "code", v: m[1] });
      i += m[0].length;
      continue;
    }
    if (ch === "[" && !inLink && (m = at(LINK, src, i))) {
      const href = safeHref(m[2]);
      if (href) {
        flush();
        out.push({ t: "a", href, c: inner(m[1], true) });
        i += m[0].length;
        continue;
      }
    }
    if (ch === "*" || (ch === "_" && !wordChar(prev))) {
      const re = ch === "*" ? BOLD[0] : BOLD[1];
      if ((m = at(re, src, i))) {
        flush();
        out.push({ t: "b", c: inner(m[1]) });
        i += m[0].length;
        continue;
      }
      const ire = ch === "*" ? ITALIC[0] : ITALIC[1];
      if ((m = at(ire, src, i)) && !/\s$/.test(m[1])) {
        flush();
        out.push({ t: "i", c: inner(m[1]) });
        i += m[0].length;
        continue;
      }
    }
    if (ch === "~" && (m = at(STRIKE, src, i))) {
      flush();
      out.push({ t: "s", c: inner(m[1]) });
      i += m[0].length;
      continue;
    }
    if (ch === "h" && !inLink && !wordChar(prev) && (m = at(URL_RE, src, i))) {
      flush();
      out.push({ t: "a", href: m[0], c: [m[0]] });
      i += m[0].length;
      continue;
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
}

/** Plain text (aria labels, tooltips): markup stripped, mentions as @Name. */
export function inlineText(nodes: MdNode[]): string {
  return nodes
    .map((n) =>
      typeof n === "string" ? n : n.t === "code" ? n.v : n.t === "mention" ? `@${n.name}` : inlineText(n.c),
    )
    .join("");
}
