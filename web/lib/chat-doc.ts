/**
 * Chat markdown <-> editor document (live-formatting chat box). Reading goes through the same
 * parser that draws sent messages (lib/chat-md.ts), so the box and the sent message agree.
 */
import type { JSONContent } from "@tiptap/core";
import { parseChat } from "@/lib/chat-md";
import type { MdNode } from "@/lib/inline-md";
import { mentionMarkup } from "@/lib/mentions";

type Mark = { type: string; attrs?: Record<string, unknown> };

// `\*` must survive editing: hide escapes from the parser, then show them as typed.
const hide = (s: string) => s.replace(/\\([\\*_~`[\]()@])/g, (_m, c: string) => String.fromCharCode(0xe000 + c.charCodeAt(0)));
const unhide = (s: string) => s.replace(/[\ue000-\ue07f]/g, (c) => `\\${String.fromCharCode(c.charCodeAt(0) - 0xe000)}`);

function inlineDoc(nodes: MdNode[], marks: Mark[] = []): JSONContent[] {
  return nodes.flatMap((n): JSONContent[] => {
    if (typeof n === "string") return n ? [{ type: "text", text: unhide(n), marks }] : [];
    switch (n.t) {
      case "code":
        return [{ type: "text", text: unhide(n.v), marks: [{ type: "code" }] }];
      case "mention":
        return [{ type: "mention", attrs: { id: n.id, label: n.name }, marks }];
      case "a":
        return inlineDoc(n.c, [...marks, { type: "link", attrs: { href: unhide(n.href) } }]);
      default:
        return inlineDoc(n.c, [...marks, { type: n.t === "b" ? "bold" : n.t === "i" ? "italic" : "strike" }]);
    }
  });
}

const para = (nodes: MdNode[]): JSONContent => ({ type: "paragraph", content: inlineDoc(nodes) });

export function toDoc(markdown: string): JSONContent {
  const content = parseChat(hide(markdown)).flatMap((b): JSONContent[] => {
    switch (b.t) {
      case "code":
        return [{ type: "codeBlock", content: b.v ? [{ type: "text", text: unhide(b.v) }] : [] }];
      case "p":
        return b.lines.map(para);
      case "quote":
        return [{ type: "blockquote", content: b.lines.map(para) }];
      default:
        return [
          {
            type: b.t === "ul" ? "bulletList" : "orderedList",
            attrs: b.t === "ol" ? { start: b.start } : undefined,
            content: b.items.map((i) => ({ type: "listItem", content: [para(i)] })),
          },
        ];
    }
  });
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

const ORDER = ["link", "bold", "italic", "strike", "code"];
const word = (s: string | undefined) => !!s && /[A-Za-z0-9]/.test(s);

function inlineMd(nodes: JSONContent[], level = 0): string {
  if (level === ORDER.length) {
    return nodes
      .map((n) =>
        n.type === "mention"
          ? mentionMarkup(String(n.attrs?.label ?? ""), String(n.attrs?.id ?? ""))
          : n.type === "hardBreak"
            ? "\n"
            : (n.text ?? ""),
      )
      .join("");
  }
  const type = ORDER[level];
  const key = (n: JSONContent) => {
    const m = n.marks?.find((x) => x.type === type);
    return m ? `${type}:${m.attrs?.href ?? ""}` : "";
  };
  let out = "";
  for (let i = 0; i < nodes.length; ) {
    const k = key(nodes[i]);
    let j = i + 1;
    while (j < nodes.length && key(nodes[j]) === k) j++;
    const inner = inlineMd(nodes.slice(i, j), level + 1);
    const text = inner.trim();
    if (!k || !text) out += inner;
    else {
      // markers must touch the text, so spaces at the edges go outside
      const lead = inner.slice(0, inner.indexOf(text));
      const tail = inner.slice(lead.length + text.length);
      let wrapped: string;
      if (type === "link") {
        const href = k.slice(5);
        wrapped = text === href ? href : `[${text}](${href.replace(/\(/g, "%28").replace(/\)/g, "%29")})`;
      } else {
        const next = nodes[j]?.text?.[0];
        const inWord = (!lead && word(out.at(-1))) || (!tail && word(next));
        const mark = type === "bold" ? "**" : type === "strike" ? "~~" : type === "code" ? "`" : inWord ? "*" : "_";
        wrapped = mark + text + mark;
      }
      out += lead + wrapped + tail;
    }
    i = j;
  }
  return out;
}

export function toMarkdown(doc: JSONContent): string {
  const line = (n: JSONContent) => inlineMd(n.content ?? []);
  return (doc.content ?? [])
    .flatMap((b): string[] => {
      const kids = b.content ?? [];
      switch (b.type) {
        case "codeBlock": {
          const code = kids.map((n) => n.text ?? "").join("");
          return code.trim() ? ["```", code, "```"] : [];
        }
        case "blockquote":
          return kids.map((p) => `> ${line(p).replace(/\n/g, "\n> ")}`);
        case "bulletList":
        case "orderedList": {
          const items = kids.map((li) => line(li.content?.[0] ?? {}).replace(/\n/g, " ")).filter((t) => t.trim());
          const start = Number(b.attrs?.start ?? 1);
          return items.map((t, i) => (b.type === "bulletList" ? `- ${t}` : `${start + i}. ${t}`));
        }
        default:
          return [line(b)];
      }
    })
    .join("\n");
}
