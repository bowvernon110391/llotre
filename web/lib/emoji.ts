/** `:shortcode` lookup for the chat box. Same bundled data as the picker, loaded on demand. */
export type EmojiItem = { id: string; name: string; native: string };
type Entry = EmojiItem & { words: string[] };
type Data = {
  emojis: Record<string, { id: string; name: string; keywords?: string[]; skins: { native: string }[] }>;
  aliases: Record<string, string>;
};

let entries: Entry[] = [];
let byId = new Map<string, string>();
let loading: Promise<void> | null = null;

export function loadEmoji() {
  loading ??= import("@emoji-mart/data").then(
    (m) => {
      const data = m.default as unknown as Data;
      entries = Object.values(data.emojis).map((e) => ({
        id: e.id,
        name: e.name,
        native: e.skins[0].native,
        words: [...e.id.split(/[_-]/), ...e.name.toLowerCase().split(/\W+/), ...(e.keywords ?? [])],
      }));
      byId = new Map(entries.map((e) => [e.id, e.native]));
      for (const [alias, id] of Object.entries(data.aliases)) {
        const native = byId.get(id);
        if (native && !byId.has(alias)) byId.set(alias, native);
      }
    },
    () => {
      loading = null; // try again next time
    },
  );
  return loading;
}

/** Exact `:shortcode:`. */
export const emojiById = (id: string) => byId.get(id.toLowerCase());

/** Best matches first: exact shortcode, shortcode prefix, then name/keywords. */
export function searchEmoji(query: string, max = 7): EmojiItem[] {
  const q = query.toLowerCase();
  const exact = byId.get(q);
  const rank = (e: Entry) => (e.native === exact ? 0 : e.id.startsWith(q) ? 1 : e.words.some((w) => w.startsWith(q)) ? 2 : 3);
  return entries
    .map((e) => ({ e, r: rank(e) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r)
    .slice(0, max)
    .map((x) => x.e);
}
