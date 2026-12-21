import { ImageResponse } from "next/og";

// iOS home-screen / Safari icon (PNG; Safari ignores SVG favicons). Same mark as app/icon.svg.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const LOGO =
  "M12 3s-7 4.5-9.5 9A5 5 0 0 0 12 18a5 5 0 0 0 9.5-6C19 7.5 12 3 12 3z M9.4 10.5h.2a1.2 1.2 0 0 1 1.2 1.2v2.6a1.2 1.2 0 0 1-1.2 1.2h-.2a1.2 1.2 0 0 1-1.2-1.2v-2.6a1.2 1.2 0 0 1 1.2-1.2z M14.4 10.5h.2a1.2 1.2 0 0 1 1.2 1.2v2.6a1.2 1.2 0 0 1-1.2 1.2h-.2a1.2 1.2 0 0 1-1.2-1.2v-2.6a1.2 1.2 0 0 1 1.2-1.2z";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0079bf" }}>
        <svg width="132" height="132" viewBox="0 3 24 18">
          <path fill="#fff" fillRule="evenodd" d={LOGO} />
        </svg>
      </div>
    ),
    size,
  );
}
