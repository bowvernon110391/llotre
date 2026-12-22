"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BoardBackground } from "@/components/board/board-background";
import { useReducedMotion } from "@/components/board/use-motion";
import { MAX_BACKGROUND_BYTES } from "@/lib/backgrounds";
import { friendlyError } from "@/lib/errors";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import type { Board } from "@/lib/types";

/** XHR because fetch has no upload progress. Resolves to an error message, or null when saved. */
function send(boardId: string, file: File, onProgress: (pct: number) => void): Promise<string | null> {
  return new Promise((resolve) => {
    const body = new FormData();
    body.set("board_id", boardId);
    body.set("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/backgrounds");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => resolve(xhr.status === 200 ? null : (xhr.response?.error ?? `Upload failed (${xhr.status})`));
    xhr.onerror = () => resolve("Network error. Check your connection.");
    xhr.send(body);
  });
}

/** Upload / replace / remove the board's background file. Changes apply immediately. */
export function BackgroundUploadPanel({ board, animate }: { board: Board; animate: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const reduced = useReducedMotion();
  const [progress, setProgress] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);
  const [dim, setDim] = useState(board.background_dim);
  const savedDim = useRef(board.background_dim);
  const upload = board.background_upload;
  const busy = progress !== null || removing;

  async function pick(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BACKGROUND_BYTES) return toast("File too large (max 10 MB)", "error");
    setProgress(0);
    const error = await send(board.id, file, setProgress);
    setProgress(null);
    if (error) return toast(error, "error");
    toast("Background updated");
    router.refresh();
  }

  async function remove() {
    if (!upload) return;
    setRemoving(true);
    const res = await fetch(`/api/backgrounds/${upload.id}`, { method: "DELETE" }).catch(() => null);
    setRemoving(false);
    // 404 = someone else already removed or replaced it; the refresh shows the current one
    if (!res?.ok && res?.status !== 404) return toast("Couldn't remove the background", "error");
    router.refresh();
  }

  async function saveDim() {
    if (dim === savedDim.current) return;
    const previous = savedDim.current;
    savedDim.current = dim;
    const { error } = await getSupabaseBrowser().from("boards").update({ background_dim: dim }).eq("id", board.id);
    if (error) {
      savedDim.current = previous;
      setDim(previous);
      toast(`Couldn't save: ${friendlyError(error)}`, "error");
    }
  }

  return (
    <div className="space-y-4">
      {upload ? (
        <div className="relative h-44 overflow-hidden rounded-md">
          <BoardBackground background={board.background} upload={upload} dim={dim} motion={animate && !reduced} />
          <span className="absolute bottom-3 left-3 text-lg font-bold text-white drop-shadow">{board.title}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          hidden
          accept=".jpg,.jpeg,.png,.webp,.gif,.json,image/jpeg,image/png,image/webp,image/gif,application/json"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = ""; // allow picking the same file again
          }}
        />
        <button type="button" disabled={busy} className="btn-primary" onClick={() => input.current?.click()}>
          {progress === null ? (upload ? "Replace" : "Upload background") : progress < 100 ? `Uploading ${progress}%` : "Processing…"}
        </button>
        {upload ? (
          <button type="button" disabled={busy} className="btn-subtle text-red-600" onClick={remove}>
            Remove
          </button>
        ) : null}
      </div>
      <p className="text-xs text-slate-500">
        JPG, PNG, WebP, GIF or Lottie (.json), up to 10 MB. Everyone on the board sees it and downloads it, so smaller is better.
      </p>

      {upload ? (
        <label className="block max-w-sm">
          <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Darken ({dim}%)</span>
          <input
            type="range"
            min={0}
            max={80}
            step={5}
            value={dim}
            className="w-full"
            onChange={(e) => setDim(Number(e.target.value))}
            onPointerUp={saveDim}
            onKeyUp={saveDim}
            onBlur={saveDim}
          />
        </label>
      ) : null}
    </div>
  );
}
