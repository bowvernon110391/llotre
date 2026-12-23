type P = { className?: string };
const base = "h-4 w-4 shrink-0";

export function StarIcon({ filled, className = "" }: P & { filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
      <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
    </svg>
  );
}

/** Llotre logo: upside-down heart with two list "nostrils" cut out (pig nose). */
export function LogoIcon({ className = "" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="currentColor" fillRule="evenodd" aria-hidden>
      <path d="M12 3s-7 4.5-9.5 9A5 5 0 0 0 12 18a5 5 0 0 0 9.5-6C19 7.5 12 3 12 3z M9.4 10.5h.2a1.2 1.2 0 0 1 1.2 1.2v2.6a1.2 1.2 0 0 1-1.2 1.2h-.2a1.2 1.2 0 0 1-1.2-1.2v-2.6a1.2 1.2 0 0 1 1.2-1.2z M14.4 10.5h.2a1.2 1.2 0 0 1 1.2 1.2v2.6a1.2 1.2 0 0 1-1.2 1.2h-.2a1.2 1.2 0 0 1-1.2-1.2v-2.6a1.2 1.2 0 0 1 1.2-1.2z" />
    </svg>
  );
}

export function XIcon({ className = "" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

/** Play / pause, for the background animation switch. */
export function MotionIcon({ playing, className = "" }: P & { playing: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={playing ? "M8 5v14M16 5v14" : "M7 4.5v15l12-7.5z"} />
    </svg>
  );
}

export function PlusIcon({ className = "" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** Six-dot drag handle. */
export function GripIcon({ className = "" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="currentColor" aria-hidden>
      <circle cx="9" cy="6" r="1.6" />
      <circle cx="15" cy="6" r="1.6" />
      <circle cx="9" cy="12" r="1.6" />
      <circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="18" r="1.6" />
      <circle cx="15" cy="18" r="1.6" />
    </svg>
  );
}

export function DotsIcon({ className = "" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="currentColor">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  );
}

export function PencilIcon({ className = "" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  );
}

export function SettingsIcon({ className = "" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

function Line({ d, className = "" }: P & { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export const MenuIcon = (p: P) => <Line {...p} d="M4 6h16M4 12h16M4 18h16" />;
export const BackIcon = (p: P) => <Line {...p} d="M19 12H5M11 18l-6-6 6-6" />;
export const TagIcon = (p: P) => <Line {...p} d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01" />;
export const UserIcon = (p: P) => <Line {...p} d="M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z" />;
export const ClockIcon = (p: P) => <Line {...p} d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2" />;
export const CheckSquareIcon = (p: P) => <Line {...p} d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />;
export const PaperclipIcon = (p: P) => <Line {...p} d="m21 12-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6L15.8 7" />;
export const ImageIcon = (p: P) => <Line {...p} d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01" />;
export const MoveIcon = (p: P) => <Line {...p} d="M5 12h14M13 6l6 6-6 6" />;
export const ArchiveIcon = (p: P) => <Line {...p} d="M3 4h18v4H3zM5 8v12h14V8M10 12h4" />;
export const TrashIcon = (p: P) => <Line {...p} d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />;
export const CommentIcon = (p: P) => <Line {...p} d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z" />;
export const RestoreIcon = (p: P) => <Line {...p} d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />;
export const BellIcon = (p: P) => <Line {...p} d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" />;
export const FilterIcon = (p: P) => <Line {...p} d="M3 5h18l-7 8v6l-4 2v-8z" />;
export const ActivityIcon = (p: P) => <Line {...p} d="M22 12h-4l-3 9L9 3l-3 9H2" />;
export const SunIcon = (p: P) => <Line {...p} d="M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />;
export const ShareIcon = (p: P) => <Line {...p} d="M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />;
export const SendIcon = (p: P) => <Line {...p} d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />;
export const SmileIcon = (p: P) => <Line {...p} d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />;
export const ReplyIcon = (p: P) => <Line {...p} d="M9 17l-5-5 5-5M4 12h11a5 5 0 0 1 5 5v2" />;
export const MoonIcon = (p: P) => <Line {...p} d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />;

export function TextIcon({ className = "" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={`${base} ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  );
}
