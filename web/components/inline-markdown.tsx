"use client";

import { Fragment, useMemo } from "react";
import { parseInline, type MdNode } from "@/lib/inline-md";

function render(nodes: MdNode[], me: string | undefined, key = ""): React.ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}${i}`;
    if (typeof n === "string") return <Fragment key={k}>{n}</Fragment>;
    switch (n.t) {
      case "b":
        return <strong key={k}>{render(n.c, me, k + ".")}</strong>;
      case "i":
        return <em key={k}>{render(n.c, me, k + ".")}</em>;
      case "s":
        return <s key={k}>{render(n.c, me, k + ".")}</s>;
      case "code":
        return <code key={k}>{n.v}</code>;
      case "mention":
        return (
          <span key={k} className={`mention${n.id === me ? " mention-me" : ""}`}>
            @{n.name}
          </span>
        );
      case "a":
        return (
          <a
            key={k}
            href={n.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            // links open; they must not start editing / tick the item / open the card
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {render(n.c, me, k + ".")}
          </a>
        );
    }
  });
}

/** Renders the inline-markdown subset (see lib/inline-md.ts). */
export function InlineMarkdown({ text, me, className = "" }: { text: string; me?: string; className?: string }) {
  const nodes = useMemo(() => parseInline(text), [text]);
  return <span className={`md-inline ${className}`}>{render(nodes, me)}</span>;
}
