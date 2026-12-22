import type { BackgroundUpload } from "@/lib/backgrounds";

export type Board = {
  id: string;
  title: string;
  background: string;
  /** Uploaded image/Lottie shown over `background` (read-only: set by DB triggers). */
  background_upload: BackgroundUpload | null;
  /** Dark overlay on the upload, 0-80 %. */
  background_dim: number;
  /** Chat messages are deleted after this many days; null = kept. */
  chat_retention_days: number | null;
  owner_id: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type List = {
  id: string;
  board_id: string;
  title: string;
  position: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Card = {
  id: string;
  list_id: string;
  board_id: string;
  title: string;
  description: string | null;
  position: string;
  cover_color: string | null;
  cover_attachment_id: string | null;
  due_date: string | null;
  due_complete: boolean;
  completed: boolean;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Label = { id: string; board_id: string; name: string | null; color: string };
export type CardLabel = { card_id: string; label_id: string; board_id: string };

export type MemberProfile = {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
};

export type BoardMember = {
  board_id: string;
  user_id: string;
  role: "owner" | "editor";
  created_at: string;
  profile?: MemberProfile;
};

export type CardMember = { card_id: string; user_id: string; board_id: string; created_at: string };

export type Checklist = { id: string; card_id: string; board_id: string; title: string; position: string };

export type ChecklistItem = {
  id: string;
  checklist_id: string;
  board_id: string;
  text: string;
  completed: boolean;
  position: string;
  due_date: string | null;
};

export type ChecklistItemMember = { item_id: string; user_id: string; board_id: string; card_id: string; created_at: string };

export type Comment = {
  id: string;
  card_id: string;
  board_id: string;
  author_id: string;
  body: string;
  created_at: string;
  updated_at: string;
};

export type Attachment = {
  id: string;
  card_id: string;
  board_id: string;
  uploader_id: string;
  filename: string;
  stored_name: string;
  mime: string;
  size_bytes: number;
  created_at: string;
};

export type Activity = {
  id: string;
  board_id: string;
  card_id: string | null;
  actor_id: string | null;
  type: string;
  data: Record<string, unknown>;
  created_at: string;
};

export type Notification = {
  id: string;
  user_id: string;
  type: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
};

export type BoardSnapshot = {
  board: Board;
  lists: List[];
  cards: Card[];
  labels: Label[];
  cardLabels: CardLabel[];
  members: BoardMember[];
  cardMembers: CardMember[];
  checklists: Checklist[];
  checklistItems: ChecklistItem[];
  itemMembers: ChecklistItemMember[];
  comments: Comment[];
  attachments: Attachment[];
};

/** Row-change message shape (same as realtime.broadcast_changes payload). */
export type Patch = {
  table: string;
  operation: "INSERT" | "UPDATE" | "DELETE";
  record?: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
};
