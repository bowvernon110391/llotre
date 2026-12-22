/** Preset board backgrounds (key stored in boards.background). */
export const BACKGROUNDS: Record<string, { label: string; css: string }> = {
  blue: { label: "Blue", css: "#0079bf" },
  orange: { label: "Orange", css: "#d29034" },
  green: { label: "Green", css: "#519839" },
  red: { label: "Red", css: "#b04632" },
  purple: { label: "Purple", css: "#89609e" },
  pink: { label: "Pink", css: "#cd5a91" },
  lime: { label: "Lime", css: "#4bbf6b" },
  sky: { label: "Sky", css: "#00aecc" },
  grey: { label: "Grey", css: "#838c91" },
  ocean: { label: "Ocean", css: "linear-gradient(135deg, #0c66e4 0%, #37b4c3 100%)" },
  sunset: { label: "Sunset", css: "linear-gradient(135deg, #f97316 0%, #db2777 100%)" },
  aurora: { label: "Aurora", css: "linear-gradient(135deg, #22c55e 0%, #0ea5e9 50%, #8b5cf6 100%)" },
  candy: { label: "Candy", css: "linear-gradient(135deg, #f472b6 0%, #a78bfa 100%)" },
  night: { label: "Night", css: "linear-gradient(135deg, #0f172a 0%, #334155 100%)" },
  forest: { label: "Forest", css: "linear-gradient(135deg, #14532d 0%, #4d7c0f 100%)" },
};

export const BACKGROUND_KEYS = Object.keys(BACKGROUNDS);

export function backgroundCss(key: string | null | undefined) {
  return (BACKGROUNDS[key ?? ""] ?? BACKGROUNDS.blue).css;
}

/** Uploaded background summary (boards.background_upload, written by DB triggers). */
export type BackgroundUpload = { id: string; kind: "image" | "lottie"; animated: boolean };

export const MAX_BACKGROUND_BYTES = 10 * 1024 * 1024;

export const uploadUrl = (id: string) => `/api/backgrounds/${id}`;
export const uploadStillUrl = (id: string) => `/api/backgrounds/${id}?still=1`;

/** Small, never-animated preview for grids. Lottie has no still, so it shows the colour. */
export function backgroundTileCss(key: string | null | undefined, upload: BackgroundUpload | null | undefined) {
  const css = backgroundCss(key);
  if (upload?.kind !== "image") return css;
  return `linear-gradient(rgb(0 0 0 / 0.25), rgb(0 0 0 / 0.25)), url("${uploadStillUrl(upload.id)}") center / cover no-repeat, ${css}`;
}
