"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { useMembers, memberName } from "@/lib/store/board-store";
import { attachmentUrl, isImage, uploadAttachments } from "@/lib/mutations/attachments";
import { Avatar } from "@/components/avatar";
import { buildExtensions, SLASH_ITEMS, type MentionItem, type SlashItem } from "./extensions";
import { listRenderer } from "./suggestion-list";

type Props = {
  /** initial markdown */
  value: string;
  onSave: (markdown: string) => void;
  onCancel: () => void;
  cardId: string;
  me?: string;
  placeholder?: string;
  /** enable the @mention picker (comments) */
  mentions?: boolean;
  saveLabel?: string;
  minHeight?: string;
};

/** WYSIWYG markdown editor: toolbar, bubble menu, "/" commands, @mentions, image paste/drop. */
export function RichEditor({
  value,
  onSave,
  onCancel,
  cardId,
  me,
  placeholder,
  mentions = false,
  saveLabel = "Save",
  minHeight = "6rem",
}: Props) {
  const members = useMembers();
  const membersRef = useRef(members);
  const popOpen = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const [uploading, setUploading] = useState(0);
  const saveRef = useRef<() => void>(() => {});
  const cancelRef = useRef(onCancel);
  const uploadRef = useRef<(files: File[], pos?: number) => void>(() => {});

  // extensions are created once; they read live data through refs
  // eslint-disable-next-line react-hooks/refs -- refs are only read inside editor callbacks, never during render
  const [extensions] = useState(() =>
    buildExtensions({
      me,
      placeholder,
      mention: mentions
        ? {
            items: ({ query }) => {
              const q = query.toLowerCase();
              return membersRef.current
                .filter((m) => memberName(m).toLowerCase().includes(q) || (m.profile?.email ?? "").toLowerCase().startsWith(q))
                .slice(0, 6)
                .map<MentionItem>((m) => ({
                  id: m.user_id,
                  label: memberName(m),
                  email: m.profile?.email,
                  avatarUrl: m.profile?.avatar_url,
                }));
            },
            render: listRenderer<MentionItem>(
              {
                itemKey: (m) => m.id,
                renderItem: (m) => (
                  <>
                    <Avatar name={m.label} url={m.avatarUrl} size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{m.label}</span>
                      <span className="block truncate text-xs text-slate-500">{m.email}</span>
                    </span>
                  </>
                ),
              },
              popOpen,
            ),
          }
        : undefined,
      slash: {
        items: ({ query }) => {
          const q = query.toLowerCase();
          const all: SlashItem[] = [
            ...SLASH_ITEMS,
            {
              title: "Image",
              hint: "Upload a picture",
              keywords: "image picture photo upload",
              run: (e, r) => {
                e.chain().focus().deleteRange(r).run();
                fileRef.current?.click();
              },
            },
          ];
          return all.filter((i) => !q || i.title.toLowerCase().includes(q) || i.keywords.includes(q));
        },
        render: listRenderer<SlashItem>(
          {
            itemKey: (i) => i.title,
            empty: "No matching block",
            renderItem: (i) => (
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.title}</span>
                <span className="block truncate text-xs text-slate-500">{i.hint}</span>
              </span>
            ),
          },
          popOpen,
        ),
      },
    }),
  );

  const editor = useEditor({
    immediatelyRender: false,
    content: value,
    contentType: "markdown",
    autofocus: "end",
    extensions,
    editorProps: {
      attributes: { class: "md md-editor", style: `min-height:${minHeight}` },
      handleKeyDown: (_view, e) => {
        if (popOpen.current) return false;
        if (e.key === "Escape") {
          e.preventDefault();
          cancelRef.current();
          return true;
        }
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          saveRef.current();
          return true;
        }
        return false;
      },
      handlePaste: (view, e) => {
        const files = Array.from(e.clipboardData?.files ?? []);
        if (!files.length) return false;
        e.preventDefault();
        uploadRef.current(files, view.state.selection.from);
        return true;
      },
      handleDrop: (view, e, _slice, moved) => {
        const files = Array.from(e.dataTransfer?.files ?? []);
        if (moved || !files.length) return false;
        e.preventDefault();
        const pos = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos ?? view.state.selection.from;
        uploadRef.current(files, pos);
        return true;
      },
    },
  });

  async function insertUploads(files: File[], pos?: number) {
    setUploading((n) => n + 1);
    const rows = await uploadAttachments(cardId, files);
    setUploading((n) => n - 1);
    const editor = editorRef.current;
    if (!rows.length || !editor || editor.isDestroyed) return;
    const content = rows.flatMap((a) =>
      isImage(a.mime)
        ? [{ type: "image", attrs: { src: attachmentUrl(a.id), alt: a.filename } }, { type: "text", text: " " }]
        : [
            {
              type: "text",
              text: a.filename,
              marks: [{ type: "link", attrs: { href: attachmentUrl(a.id) } }],
            },
            { type: "text", text: " " },
          ],
    );
    const at = pos ?? editor.state.selection.from;
    editor.chain().focus().insertContentAt(Math.min(at, editor.state.doc.content.size), content).run();
  }

  useEffect(() => {
    membersRef.current = members;
    editorRef.current = editor;
    cancelRef.current = onCancel;
    uploadRef.current = (files, pos) => void insertUploads(files, pos);
    saveRef.current = () => {
      if (!editor) return;
      onSave(editor.isEmpty ? "" : editor.getMarkdown().trim());
    };
  });

  return (
    <div>
      <div className="rounded-md border border-slate-300 bg-white focus-within:border-trello focus-within:ring-1 focus-within:ring-trello dark:border-slate-700 dark:bg-slate-900">
        {editor ? <Toolbar editor={editor} onImage={() => fileRef.current?.click()} /> : null}
        {editor ? <SelectionBubble editor={editor} /> : null}
        <EditorContent editor={editor} className="px-3 py-2" />
        {uploading ? <div className="px-3 pb-2 text-xs text-slate-500">Uploading…</div> : null}
      </div>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void insertUploads(files);
        }}
      />
      <div className="mt-1 flex items-center gap-1">
        <button className="btn-primary" onMouseDown={(e) => e.preventDefault()} onClick={() => saveRef.current()} disabled={!!uploading}>
          {saveLabel}
        </button>
        <button className="btn-subtle" onClick={onCancel}>Cancel</button>
        <span className="ml-auto hidden text-xs text-slate-400 sm:inline">
          Markdown works · type / for blocks{mentions ? " · @ to mention" : ""} · Ctrl+Enter to save
        </span>
      </div>
    </div>
  );
}

type Btn = { label: string; title: string; active?: boolean; run: () => void; cls?: string };

function ToolButton({ b }: { b: Btn }) {
  return (
    <button
      type="button"
      title={b.title}
      aria-label={b.title}
      aria-pressed={b.active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={b.run}
      className={`min-w-7 rounded px-1.5 py-1 text-xs leading-none ${b.cls ?? ""} ${
        b.active ? "bg-trello/15 text-trello" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      }`}
    >
      {b.label}
    </button>
  );
}

function setLink(editor: Editor) {
  const prev = (editor.getAttributes("link").href as string | undefined) ?? "";
  const url = window.prompt("Link URL (leave empty to remove)", prev);
  if (url === null) return;
  const chain = editor.chain().focus().extendMarkRange("link");
  if (!url.trim()) chain.unsetLink().run();
  else chain.setLink({ href: url.trim() }).run();
}

function useActive(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      link: e.isActive("link"),
    }),
  });
}

function Toolbar({ editor, onImage }: { editor: Editor; onImage: () => void }) {
  const a = useActive(editor);
  const c = () => editor.chain().focus();
  const groups: Btn[][] = [
    [
      { label: "B", title: "Bold (Ctrl+B)", active: a.bold, run: () => c().toggleBold().run(), cls: "font-bold" },
      { label: "I", title: "Italic (Ctrl+I)", active: a.italic, run: () => c().toggleItalic().run(), cls: "italic" },
      { label: "S", title: "Strikethrough", active: a.strike, run: () => c().toggleStrike().run(), cls: "line-through" },
      { label: "</>", title: "Inline code", active: a.code, run: () => c().toggleCode().run(), cls: "font-mono" },
    ],
    [
      { label: "H1", title: "Heading 1", active: a.h1, run: () => c().toggleHeading({ level: 1 }).run(), cls: "font-semibold" },
      { label: "H2", title: "Heading 2", active: a.h2, run: () => c().toggleHeading({ level: 2 }).run(), cls: "font-semibold" },
      { label: "H3", title: "Heading 3", active: a.h3, run: () => c().toggleHeading({ level: 3 }).run(), cls: "font-semibold" },
    ],
    [
      { label: "•", title: "Bulleted list", active: a.bullet, run: () => c().toggleBulletList().run(), cls: "text-base" },
      { label: "1.", title: "Numbered list", active: a.ordered, run: () => c().toggleOrderedList().run() },
      { label: "☑", title: "To-do list", active: a.task, run: () => c().toggleTaskList().run(), cls: "text-sm" },
      { label: "❝", title: "Quote", active: a.quote, run: () => c().toggleBlockquote().run(), cls: "text-sm" },
      { label: "{ }", title: "Code block", active: a.codeBlock, run: () => c().toggleCodeBlock().run(), cls: "font-mono" },
    ],
    [
      { label: "Link", title: "Link", active: a.link, run: () => setLink(editor) },
      { label: "Image", title: "Insert image", run: onImage },
    ],
  ];
  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 px-1 py-1 dark:border-slate-700">
      {groups.map((g, i) => (
        <div key={i} className="flex items-center gap-0.5 border-r border-slate-200 pr-1 last:border-r-0 dark:border-slate-700">
          {g.map((b) => (
            <ToolButton key={b.title} b={b} />
          ))}
        </div>
      ))}
    </div>
  );
}

function SelectionBubble({ editor }: { editor: Editor }) {
  const a = useActive(editor);
  const c = () => editor.chain().focus();
  const btns: Btn[] = [
    { label: "B", title: "Bold", active: a.bold, run: () => c().toggleBold().run(), cls: "font-bold" },
    { label: "I", title: "Italic", active: a.italic, run: () => c().toggleItalic().run(), cls: "italic" },
    { label: "S", title: "Strikethrough", active: a.strike, run: () => c().toggleStrike().run(), cls: "line-through" },
    { label: "</>", title: "Inline code", active: a.code, run: () => c().toggleCode().run(), cls: "font-mono" },
    { label: "Link", title: "Link", active: a.link, run: () => setLink(editor) },
  ];
  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ editor: e, from, to }) => from !== to && !e.isActive("codeBlock") && !e.isActive("image")}
      className="z-[60] flex gap-0.5 rounded-md border border-slate-200 bg-white p-0.5 shadow-lg dark:border-slate-700 dark:bg-slate-800"
    >
      {btns.map((b) => (
        <ToolButton key={b.title} b={b} />
      ))}
    </BubbleMenu>
  );
}
