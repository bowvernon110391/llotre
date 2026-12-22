"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { InputRule } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { Slice } from "@tiptap/pm/model";
import { PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import Blockquote from "@tiptap/extension-blockquote";
import { ListItem } from "@tiptap/extension-list";
import Mention from "@tiptap/extension-mention";
import { Extension } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import Suggestion, { type SuggestionOptions } from "@tiptap/suggestion";
import { emojiById, loadEmoji, searchEmoji, type EmojiItem } from "@/lib/emoji";
import { toDoc, toMarkdown } from "@/lib/chat-doc";
import { toMarkup } from "@/lib/mentions";
import { Avatar } from "@/components/avatar";
import { listRenderer } from "@/components/editor/suggestion-list";
import type { MentionItem } from "@/components/editor/extensions";
import { boxClass, type ChatInputProps } from "./chat-input";

/** Typing [text](https://…) makes a link (Tiptap only links bare URLs). */
const LinkRule = Extension.create({
  name: "chatLinkRule",
  addInputRules() {
    return [
      new InputRule({
        find: /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/,
        handler: ({ state, range, match }) => {
          const link = state.schema.marks.link.create({ href: match[2] });
          state.tr.replaceWith(range.from, range.to, state.schema.text(match[1], [link])).removeStoredMark(link);
        },
      }),
    ];
  },
});

/** `:smi` opens a list of emoji; `:smile:` is replaced right away. */
const EmojiCodes = Extension.create<{ suggestion: Partial<SuggestionOptions<EmojiItem, EmojiItem>> }>({
  name: "chatEmoji",
  addOptions() {
    return { suggestion: {} };
  },
  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|\s)(:([a-z0-9_+-]+):)$/i,
        handler: ({ state, range, match }) => {
          const native = emojiById(match[2]);
          if (!native) return null;
          state.tr.insertText(native, range.from + match[0].length - match[1].length, range.to);
        },
      }),
    ];
  },
  addProseMirrorPlugins() {
    return [
      Suggestion<EmojiItem, EmojiItem>({
        editor: this.editor,
        pluginKey: new PluginKey("chatEmoji"),
        char: ":",
        minQueryLength: 2, // leaves :) and :D alone
        allow: ({ editor }) => !editor.isActive("codeBlock") && !editor.isActive("code"),
        command: ({ editor, range, props }) =>
          editor.chain().focus().insertContentAt(range, { type: "text", text: `${props.native} ` }).run(),
        ...this.options.suggestion,
      }),
    ];
  },
});

/**
 * Chat box that formats while typing (mouse/trackpad devices; see chat-input.tsx).
 * Only offers what a sent message can show: no headings, tables, nesting or images.
 * `onChange` gets markdown with mention markup already in it.
 */
export default function ChatRichInput(props: ChatInputProps & { focusedRef: React.RefObject<boolean> }) {
  const { value, picked, placeholder, focusedRef } = props;
  const live = useRef(props);
  const emitted = useRef(value);
  const matches = useRef(0); // people shown in the open @ popup
  const popOpen = useRef(false);
  const emojiMatches = useRef(0);
  const emojiOpen = useRef(false);
  const breaking = useRef(false);
  useEffect(() => void loadEmoji(), []);
  useEffect(() => {
    live.current = props;
  });

  // eslint-disable-next-line react-hooks/refs -- refs are only read inside editor callbacks, never during render
  const [extensions] = useState(() => [
    StarterKit.configure({
      heading: false,
      horizontalRule: false,
      underline: false,
      trailingNode: false,
      blockquote: false,
      listItem: false,
      bulletList: { HTMLAttributes: { class: "list-disc pl-5" } },
      orderedList: { HTMLAttributes: { class: "list-decimal pl-5" } },
      codeBlock: {
        HTMLAttributes: { class: "overflow-x-auto rounded-md bg-slate-900 p-2 font-mono text-xs text-slate-100 dark:bg-black/60" },
      },
      link: { openOnClick: false, autolink: true, shouldAutoLink: (url) => /^https?:\/\//i.test(url) },
    }),
    Blockquote.extend({ content: "paragraph+" }).configure({
      HTMLAttributes: { class: "border-l-4 border-slate-300 pl-2 text-slate-600 dark:border-slate-500 dark:text-slate-400" },
    }),
    ListItem.extend({ content: "paragraph" }),
    LinkRule,
    EmojiCodes.configure({
      suggestion: {
        items: ({ query }) => {
          const found = searchEmoji(query);
          emojiMatches.current = found.length;
          return found;
        },
        render: listRenderer<EmojiItem>(
          {
            itemKey: (e) => e.id,
            renderItem: (e) => (
              <>
                <span className="text-lg leading-none">{e.native}</span>
                <span className="truncate">:{e.id}:</span>
              </>
            ),
          },
          emojiOpen,
        ),
      },
    }),
    Placeholder.configure({ placeholder }),
    Mention.configure({
      renderHTML: ({ node }) => ["span", { class: "mention" }, `@${node.attrs.label ?? ""}`],
      renderText: ({ node }) => `@${node.attrs.label ?? ""}`,
      suggestion: {
        items: ({ query }): MentionItem[] => {
          const q = query.toLowerCase();
          const found = live.current.people
            .filter((p) => p.name.toLowerCase().includes(q) || (p.email ?? "").toLowerCase().includes(q))
            .slice(0, 6)
            .map((p) => ({ id: p.id, label: p.name, email: p.email, avatarUrl: p.avatar_url }));
          matches.current = found.length;
          return found;
        },
        render: listRenderer<MentionItem>(
          {
            itemKey: (m) => m.id,
            renderItem: (m) => (
              <>
                <Avatar name={m.label} url={m.avatarUrl} size={20} />
                <span className="truncate">{m.label}</span>
              </>
            ),
          },
          popOpen,
        ),
      },
    }),
  ]);

  /** What Enter does in a normal editor: new line / list item, leave an empty item, start a code block. */
  function newLine(view: EditorView) {
    breaking.current = true;
    const enter = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
    view.someProp("handleKeyDown", (f) => f(view, enter));
    breaking.current = false;
    view.dispatch(view.state.tr.scrollIntoView());
  }

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: toDoc(toMarkup(value, picked)),
    onCreate: ({ editor: e }) => {
      if (focusedRef.current) e.commands.focus("end");
    },
    onUpdate: ({ editor: e }) => {
      emitted.current = toMarkdown(e.getJSON());
      live.current.onChange(emitted.current);
    },
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": placeholder,
        class: `${boxClass(props.bare)} md-inline md-editor chat-editor max-h-36 overflow-y-auto`,
      },
      handleKeyDown: (view, e) => {
        if (breaking.current || e.isComposing || view.composing) return false;
        if (popOpen.current && (matches.current || e.key === "Escape")) return false;
        if (emojiOpen.current && (emojiMatches.current || e.key === "Escape")) return false;
        if (e.key === "Escape") {
          e.preventDefault();
          live.current.onCancel();
          return true;
        }
        if (e.key !== "Enter") return false;
        e.preventDefault();
        const { $from } = view.state.selection;
        const fence = $from.parent.type.name === "paragraph" && /^```[a-z]*$/i.test($from.parent.textContent);
        if (e.shiftKey || fence) newLine(view);
        else live.current.onSubmit();
        return true;
      },
      handlePaste: (view, e) => {
        const files = [...(e.clipboardData?.files ?? [])];
        if (files.length && live.current.onFiles) {
          live.current.onFiles(files);
          return true;
        }
        const text = e.clipboardData?.getData("text/plain").replace(/\r\n?/g, "\n");
        const { selection, schema, tr } = view.state;
        if (
          !text ||
          selection.$from.parent.type.spec.code ||
          e.clipboardData?.getData("text/html").includes("data-pm-slice") || // copied from an editor
          (!selection.empty && /^https?:\/\/\S+$/.test(text.trim())) // URL over a selection = link
        ) {
          return false;
        }
        // pasted text is read as markdown, like in the plain box
        view.dispatch(tr.replaceSelection(Slice.maxOpen(schema.nodeFromJSON(toDoc(text)).content)).scrollIntoView());
        return true;
      },
    },
  });

  useImperativeHandle(
    props.insertRef,
    () => (text: string) => {
      if (!editor) return;
      if (text) editor.view.dispatch(editor.state.tr.insertText(text).scrollIntoView());
      editor.commands.focus();
    },
    [editor],
  );

  // Changed from outside (sent, draft cleared).
  useEffect(() => {
    if (!editor || value === emitted.current) return;
    emitted.current = value;
    editor.commands.setContent(toDoc(toMarkup(value, picked)), { emitUpdate: false });
  }, [editor, value, picked]);

  return <EditorContent editor={editor} className="min-w-0 flex-1" />;
}
