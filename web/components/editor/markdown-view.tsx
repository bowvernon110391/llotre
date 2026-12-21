"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { buildExtensions } from "./extensions";

/**
 * Read-only markdown renderer (same schema as the editor, so output matches).
 * `onChange` enables ticking task checkboxes; it receives the updated markdown.
 */
export function MarkdownView({
  value,
  me,
  onChange,
  onImageClick,
  className = "",
}: {
  value: string;
  me?: string;
  onChange?: (markdown: string) => void;
  onImageClick?: (src: string, alt: string) => void;
  className?: string;
}) {
  const changeRef = useRef(onChange);
  const imageRef = useRef(onImageClick);
  const [extensions] = useState(() => buildExtensions({ me, onTaskToggle: !!onChange }));

  const editor = useEditor({
    immediatelyRender: false,
    editable: false,
    content: value,
    contentType: "markdown",
    extensions,
    editorProps: {
      attributes: { class: `md ${className}` },
      handleClickOn: (_view, _pos, node) => {
        if (node.type.name !== "image" || !imageRef.current) return false;
        imageRef.current(String(node.attrs.src), String(node.attrs.alt ?? ""));
        return true;
      },
    },
    onUpdate: ({ editor: e }) => changeRef.current?.(e.getMarkdown().trim()),
  });

  useEffect(() => {
    changeRef.current = onChange;
    imageRef.current = onImageClick;
  });

  // adopt remote edits (realtime) without emitting an update
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (editor.getMarkdown().trim() === value.trim()) return;
    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);

  return <EditorContent editor={editor} />;
}
