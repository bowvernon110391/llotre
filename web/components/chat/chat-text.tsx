"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { memo, useEffect, useMemo, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { parseChat } from "@/lib/chat-md";
import { openCard } from "@/lib/card-url";
import { closeChat } from "@/lib/store/chat-store";
import { renderInline } from "@/components/inline-markdown";
import type { MdNode } from "@/lib/inline-md";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const BOARD_PATH = new RegExp(`^/boards/(${UUID})/?$`);
const ID = new RegExp(`^${UUID}$`);

export const isPhone = () => window.matchMedia("(max-width: 639px)").matches;

function cardLink(href: string): { boardId: string; cardId: string } | null {
  try {
    const url = new URL(href);
    const boardId = url.origin === window.location.origin ? BOARD_PATH.exec(url.pathname)?.[1] : undefined;
    const cardId = url.searchParams.get("card") ?? "";
    return boardId && ID.test(cardId) ? { boardId, cardId } : null;
  } catch {
    return null;
  }
}

const titles = new Map<string, Promise<string | null>>();
function cardTitle(id: string) {
  let p = titles.get(id);
  if (!p) {
    p = Promise.resolve(getSupabaseBrowser().from("cards").select("title").eq("id", id).maybeSingle()).then(
      ({ data }: { data: { title: string } | null }) => data?.title ?? null,
      () => null,
    );
    titles.set(id, p);
    setTimeout(() => titles.delete(id), 60_000); // renamed cards catch up
  }
  return p;
}

/** A pasted card link: shows the card's title; plain link when I can't see the card. */
function CardChip({ boardId, cardId, fallback }: { boardId: string; cardId: string; fallback: React.ReactNode }) {
  const [title, setTitle] = useState<string | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    let off = false;
    void cardTitle(cardId).then((t) => !off && setTitle(t));
    return () => {
      off = true;
    };
  }, [cardId]);

  if (title === null) return fallback;
  return (
    <Link
      href={`/boards/${boardId}?card=${cardId}`}
      onClick={(e) => {
        if (pathname === `/boards/${boardId}` && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          openCard(cardId);
        }
        if (isPhone()) closeChat();
      }}
      className="inline-flex max-w-full items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 align-middle text-xs font-medium text-slate-800! no-underline! hover:border-trello dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100!"
    >
      <span className="h-2.5 w-2 shrink-0 rounded-sm bg-trello" />
      <span className="truncate">{title}</span>
    </Link>
  );
}

const link = (href: string, fallback: React.ReactNode) => {
  const c = cardLink(href);
  return c ? <CardChip {...c} fallback={fallback} /> : null;
};

/** Message body: blocks from lib/chat-md.ts, drawn as React elements (never HTML). */
export const ChatText = memo(function ChatText({ body, me }: { body: string; me: string }) {
  const blocks = useMemo(() => parseChat(body), [body]);
  const lines = (ls: MdNode[][]) =>
    ls.map((l, i) => (
      <span key={i}>
        {i ? <br /> : null}
        {renderInline(l, me, link)}
      </span>
    ));
  return (
    <div className="md-inline space-y-1.5 text-sm">
      {blocks.map((b, i) => {
        switch (b.t) {
          case "code":
            return (
              <pre key={i} className="overflow-x-auto rounded-md bg-slate-900 p-2 font-mono text-xs text-slate-100 dark:bg-black/60">
                {b.v}
              </pre>
            );
          case "quote":
            return (
              <blockquote key={i} className="border-l-4 border-slate-300 pl-2 text-slate-600 dark:border-slate-500 dark:text-slate-400">
                {lines(b.lines)}
              </blockquote>
            );
          case "p":
            return <p key={i}>{lines(b.lines)}</p>;
          default: {
            const items = b.items.map((it, j) => <li key={j}>{renderInline(it, me, link)}</li>);
            return b.t === "ul" ? (
              <ul key={i} className="list-disc pl-5">{items}</ul>
            ) : (
              <ol key={i} start={b.start} className="list-decimal pl-5">{items}</ol>
            );
          }
        }
      })}
    </div>
  );
});
