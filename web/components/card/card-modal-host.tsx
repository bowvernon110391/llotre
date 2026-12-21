"use client";

import { useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { useBoard } from "@/lib/store/board-store";
import { closeCard } from "@/lib/card-url";
import { CardModal } from "./card-modal";

const noop = () => () => {};

/** Renders the card modal for `?card=<id>`. Client-only (portal + relative times). */
export function CardModalHost() {
  const cardId = useSearchParams().get("card");
  const exists = useBoard((s) => (cardId ? !!s.cards[cardId] : false));
  const mounted = useSyncExternalStore(noop, () => true, () => false);

  if (!mounted || !cardId) return null;
  if (!exists) {
    return (
      <div className="fixed inset-x-0 top-16 z-50 mx-auto w-fit rounded bg-slate-800 px-4 py-2 text-sm text-white shadow">
        Card not found.{" "}
        <button className="underline" onClick={closeCard}>
          Close
        </button>
      </div>
    );
  }
  return <CardModal key={cardId} cardId={cardId} />;
}
