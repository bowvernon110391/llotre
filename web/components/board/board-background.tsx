"use client";

import { useEffect, useRef } from "react";
import type { AnimationItem } from "lottie-web";
import { backgroundCss, uploadStillUrl, uploadUrl, type BackgroundUpload } from "@/lib/backgrounds";

/**
 * Fills its (positioned) parent: colour, then the uploaded file, then the dark overlay.
 * Anything that fails to load simply leaves the layer below it visible.
 */
export function BoardBackground({
  background,
  upload,
  dim,
  motion,
  paused = false,
}: {
  background: string;
  upload: BackgroundUpload | null;
  dim: number;
  /** false = show a still instead of the animation. */
  motion: boolean;
  /** Temporary freeze (e.g. while dragging). */
  paused?: boolean;
}) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: backgroundCss(background) }}>
      {upload?.kind === "image" ? (
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage: [
              // GIFs can't be paused, so motion off = only the still
              ...(motion || !upload.animated ? [`url("${uploadUrl(upload.id)}")`] : []),
              `url("${uploadStillUrl(upload.id)}")`,
            ].join(", "),
          }}
        />
      ) : null}
      {upload?.kind === "lottie" ? <LottieLayer key={upload.id} id={upload.id} playing={motion && !paused} /> : null}
      {upload && dim > 0 ? <div className="absolute inset-0 bg-black" style={{ opacity: dim / 100 }} /> : null}
    </div>
  );
}

/** The player is only downloaded when a board actually uses a Lottie file. */
function LottieLayer({ id, playing }: { id: string; playing: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const anim = useRef<AnimationItem | null>(null);
  const wantPlay = useRef(playing);

  useEffect(() => {
    wantPlay.current = playing;
    if (playing) anim.current?.play();
    else anim.current?.pause();
  }, [playing]);

  // Also torn down while the route is hidden (Next keeps old routes mounted), so it never
  // runs in the background. Hidden tabs stop by themselves (requestAnimationFrame).
  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      try {
        const [{ default: lottie }, animationData] = await Promise.all([
          import("lottie-web/build/player/lottie_light"),
          fetch(uploadUrl(id), { signal: abort.signal }).then((r) => {
            if (!r.ok) throw new Error(`background ${r.status}`);
            return r.json();
          }),
        ]);
        if (abort.signal.aborted || !host.current) return;
        const a = lottie.loadAnimation({
          container: host.current,
          renderer: "svg",
          loop: true,
          autoplay: false,
          animationData,
          rendererSettings: { preserveAspectRatio: "xMidYMid slice" },
        });
        a.setSubframe(false); // draw at the file's own frame rate, not the display's
        anim.current = a;
        if (wantPlay.current) a.play();
        else a.goToAndStop(Math.floor(a.totalFrames / 2), true); // first frames are often empty
      } catch (e) {
        if (!abort.signal.aborted) console.error("Lottie background failed", e);
      }
    })();
    return () => {
      abort.abort();
      anim.current?.destroy();
      anim.current = null;
    };
  }, [id]);

  return <div ref={host} className="absolute inset-0" />;
}
