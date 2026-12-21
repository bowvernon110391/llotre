import { Extension, type AnyExtension, type Editor, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Image from "@tiptap/extension-image";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import Mention from "@tiptap/extension-mention";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import Suggestion, { type SuggestionOptions } from "@tiptap/suggestion";
import { createLowlight, common } from "lowlight";
import { mentionMarkup } from "@/lib/mentions";

const lowlight = createLowlight(common);

/** Stored mention markup `@[Name](uuid)` (see lib/mentions.ts and the SQL mention regex). */
const MENTION_TOKEN = /^@\[([^\]]*)\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/;

export type MentionItem = { id: string; label: string; email?: string; avatarUrl?: string | null };

export type SlashItem = {
  title: string;
  hint: string;
  keywords: string;
  run: (editor: Editor, range: Range) => void;
};

export type ExtensionOptions = {
  /** Current user id (own mentions get a stronger highlight). */
  me?: string;
  placeholder?: string;
  /** Read-only view: allow ticking task checkboxes. */
  onTaskToggle?: boolean;
  mention?: Omit<SuggestionOptions<MentionItem>, "editor">;
  slash?: Omit<SuggestionOptions<SlashItem>, "editor">;
};

const MentionMd = Mention.extend({
  markdownTokenizer: {
    name: "mention",
    level: "inline",
    start: (src: string) => src.indexOf("@["),
    tokenize(src: string) {
      const m = MENTION_TOKEN.exec(src);
      if (!m) return undefined;
      return { type: "mention", raw: m[0], label: m[1], id: m[2] };
    },
  },
  parseMarkdown: (token, h) => h.createNode("mention", { id: token.id, label: token.label }),
  renderMarkdown: (node) => mentionMarkup(String(node.attrs?.label ?? ""), String(node.attrs?.id ?? "")),
});

/**
 * Built-in read-only toggling only calls back with a stale node; this also
 * writes the new `checked` into the doc (via fresh getPos) so onUpdate fires.
 */
const ToggleableTaskItem = TaskItem.extend({
  addNodeView() {
    const parent = this.parent?.();
    if (!parent) return null;
    return (props) => {
      const view = parent(props);
      const box = (view.dom as HTMLElement).querySelector("input[type=checkbox]");
      box?.addEventListener("change", (e) => {
        const { editor, getPos } = props;
        if (editor.isEditable || typeof getPos !== "function") return;
        const pos = getPos();
        const node = typeof pos === "number" ? editor.state.doc.nodeAt(pos) : null;
        if (pos === undefined || !node) return;
        const checked = (e.target as HTMLInputElement).checked;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked }));
      });
      return view;
    };
  },
});

const SlashCommand = Extension.create<{ suggestion: Omit<SuggestionOptions<SlashItem>, "editor"> }>({
  name: "slashCommand",
  addOptions() {
    return { suggestion: { char: "/" } };
  },
  addProseMirrorPlugins() {
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        pluginKey: new PluginKey("slashCommand"),
        char: "/",
        startOfLine: false,
        command: ({ editor, range, props }) => props.run(editor, range),
        ...this.options.suggestion,
      }),
    ];
  },
});

export const SLASH_ITEMS: SlashItem[] = [
  { title: "Text", hint: "Plain paragraph", keywords: "paragraph p", run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { title: "Heading 1", hint: "Big section heading", keywords: "h1 title", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { title: "Heading 2", hint: "Medium heading", keywords: "h2 subtitle", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { title: "Heading 3", hint: "Small heading", keywords: "h3", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
  { title: "Bulleted list", hint: "- item", keywords: "ul bullet unordered", run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { title: "Numbered list", hint: "1. item", keywords: "ol ordered number", run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { title: "To-do list", hint: "- [ ] task", keywords: "todo task checkbox check", run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
  { title: "Quote", hint: "> quote", keywords: "blockquote", run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { title: "Code block", hint: "``` code", keywords: "code pre snippet", run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { title: "Divider", hint: "---", keywords: "hr rule line separator", run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
];

export function buildExtensions(opts: ExtensionOptions = {}): AnyExtension[] {
  const exts: AnyExtension[] = [
    StarterKit.configure({
      codeBlock: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: "https",
        HTMLAttributes: { target: "_blank", rel: "noopener noreferrer nofollow" },
      },
    }),
    TaskList,
    opts.onTaskToggle
      ? ToggleableTaskItem.configure({ nested: true, onReadOnlyChecked: () => true })
      : TaskItem.configure({ nested: true }),
    Image.configure({ inline: true, allowBase64: false }),
    CodeBlockLowlight.configure({ lowlight }),
    MentionMd.configure({
      renderHTML: ({ node }) => [
        "span",
        { class: `mention${node.attrs.id === opts.me ? " mention-me" : ""}`, "data-id": node.attrs.id },
        `@${node.attrs.label ?? ""}`,
      ],
      renderText: ({ node }) => `@${node.attrs.label ?? ""}`,
      ...(opts.mention ? { suggestion: opts.mention } : {}),
    }),
    Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
  ];
  if (opts.placeholder) exts.push(Placeholder.configure({ placeholder: opts.placeholder }));
  if (opts.slash) exts.push(SlashCommand.configure({ suggestion: opts.slash }));
  return exts;
}
