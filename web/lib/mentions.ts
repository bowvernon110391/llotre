/** Mention markup stored in comment bodies: @[Display Name](<uuid>) — must match the SQL regex. */
export const MENTION_RE = /@\[([^\]]*)\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/g;

export const mentionMarkup = (name: string, userId: string) => `@[${name.replace(/[[\]]/g, "")}](${userId})`;

export type BodyPart = { kind: "text"; text: string } | { kind: "mention"; name: string; userId: string };

export function parseBody(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let last = 0;
  for (const m of body.matchAll(MENTION_RE)) {
    if (m.index > last) parts.push({ kind: "text", text: body.slice(last, m.index) });
    parts.push({ kind: "mention", name: m[1], userId: m[2] });
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push({ kind: "text", text: body.slice(last) });
  return parts;
}

/** "@Name" plain text (excerpts, editing). */
export const plainBody = (body: string) => body.replace(MENTION_RE, "@$1");

/**
 * Editor works on plain text ("@Second Tester"); markup is restored on save for
 * names that were picked from the list. Longest names first so "Ann Lee" beats "Ann".
 */
export function toMarkup(text: string, picked: { name: string; userId: string }[]) {
  const uniq = [...new Map(picked.map((p) => [p.userId, p])).values()].sort((a, b) => b.name.length - a.name.length);
  let out = text;
  for (const p of uniq) {
    const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(^|[^\\w\\]])@${esc}(?![\\w])`, "g"), (_m, pre: string) => `${pre}${mentionMarkup(p.name, p.userId)}`);
  }
  return out;
}

/** Mentions inside an existing body, for re-editing. */
export function mentionsIn(body: string) {
  return [...body.matchAll(MENTION_RE)].map((m) => ({ name: m[1], userId: m[2] }));
}
