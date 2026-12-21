/* eslint-disable @next/next/no-img-element -- external Google avatar URLs */
const COLORS = ["#0079bf", "#d29034", "#519839", "#b04632", "#89609e", "#cd5a91", "#00aecc", "#838c91"];

function colorFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return COLORS[Math.abs(h) % COLORS.length];
}

function initials(name: string) {
  const parts = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function Avatar({
  name,
  url,
  size = 32,
  className = "",
}: {
  name: string;
  url?: string | null;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        title={name}
        referrerPolicy="no-referrer"
        style={style}
        className={`shrink-0 rounded-full object-cover ring-2 ring-white/70 ${className}`}
      />
    );
  }
  return (
    <span
      title={name}
      style={{ ...style, background: colorFor(name) }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white/70 ${className}`}
    >
      {initials(name)}
    </span>
  );
}
