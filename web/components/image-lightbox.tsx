"use client";

/* eslint-disable @next/next/no-img-element -- authenticated same-origin route */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "@/components/icons";

const MIN = 1;
const MAX = 8;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Full-screen image viewer.
 * - click / double-click image: toggle 1x <-> 2.5x at the pointer
 * - mouse wheel / trackpad pinch (ctrl+wheel): zoom around the pointer
 * - drag: pan when zoomed;  touch: one finger pans, two fingers pinch-zoom
 * - +/-/0 keys zoom; Escape or clicking the backdrop closes
 */
export function ImageLightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [gesturing, setGesturing] = useState(false); // no CSS transition while dragging/pinching
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; scale: number } | null>(null);

  /** Zoom to `next`, keeping the image point under (cx, cy) fixed on screen. */
  function zoomAt(next: number, cx: number, cy: number) {
    const r = stage.current?.getBoundingClientRect();
    const s = clamp(next, MIN, MAX);
    if (!r) return;
    const ox = cx - (r.left + r.width / 2);
    const oy = cy - (r.top + r.height / 2);
    setPos((p) => (s === 1 ? { x: 0, y: 0 } : { x: ox - ((ox - p.x) * s) / scale, y: oy - ((oy - p.y) * s) / scale }));
    setScale(s);
  }

  const reset = () => {
    setScale(1);
    setPos({ x: 0, y: 0 });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // capture phase + preventDefault: the card Modal underneath must not close too
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === "+" || e.key === "=") setScale((s) => clamp(s * 1.25, MIN, MAX));
      else if (e.key === "-") setScale((s) => {
        const n = clamp(s / 1.25, MIN, MAX);
        if (n === 1) setPos({ x: 0, y: 0 });
        return n;
      });
      else if (e.key === "0") reset();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  // Non-passive wheel listener so preventDefault works (React's onWheel is passive).
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomAt(scale * factor, e.clientX, e.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  function onPointerDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setGesturing(true);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale };
      drag.current = null;
    } else {
      drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y, moved: false };
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((pinch.current.scale * dist) / pinch.current.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    if (scale > 1) setPos({ x: d.px + dx, y: d.py + dy });
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) setGesturing(false);
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    // a plain click on the image toggles zoom at that point
    if ((e.target as HTMLElement).tagName === "IMG") {
      if (scale > 1) reset();
      else zoomAt(2.5, e.clientX, e.clientY);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal
      aria-label={alt || "Image"}
      className="fixed inset-0 z-[60] flex flex-col bg-black/90 text-white"
    >
      <div className="flex items-center gap-2 px-3 py-2 text-sm">
        <span className="min-w-0 flex-1 truncate opacity-80">{alt}</span>
        <button className="rounded px-2 py-1 hover:bg-white/15" aria-label="Zoom out" onClick={() => setScale((s) => { const n = clamp(s / 1.5, MIN, MAX); if (n === 1) setPos({ x: 0, y: 0 }); return n; })}>
          −
        </button>
        <button className="w-14 rounded px-2 py-1 tabular-nums hover:bg-white/15" aria-label="Reset zoom" onClick={reset}>
          {Math.round(scale * 100)}%
        </button>
        <button className="rounded px-2 py-1 hover:bg-white/15" aria-label="Zoom in" onClick={() => setScale((s) => clamp(s * 1.5, MIN, MAX))}>
          +
        </button>
        <a href={src} target="_blank" rel="noreferrer" className="rounded px-2 py-1 hover:bg-white/15">
          Open original
        </a>
        <button className="rounded-full p-1.5 hover:bg-white/15" aria-label="Close image" onClick={onClose}>
          <XIcon className="h-5 w-5" />
        </button>
      </div>
      <div
        ref={stage}
        className={`relative flex-1 touch-none select-none overflow-hidden ${scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={(e) => {
          // backdrop click (not on the image) closes when not zoomed
          if (e.target === e.currentTarget && scale === 1) onClose();
        }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="absolute left-1/2 top-1/2 max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] object-contain shadow-2xl"
          style={{
            transform: `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
            transition: gesturing ? "none" : "transform 120ms ease-out",
          }}
        />
      </div>
      <div className="pb-2 text-center text-xs opacity-60">Click to zoom · scroll to zoom · drag to pan · Esc to close</div>
    </div>,
    document.body,
  );
}
