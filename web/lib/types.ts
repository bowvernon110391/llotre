export type Board = {
  id: string;
  title: string;
  background: string;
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

export type BoardSnapshot = {
  board: Board;
  lists: List[];
  cards: Card[];
  labels: Label[];
  cardLabels: CardLabel[];
  members: BoardMember[];
};

/** Row-change message shape (same as realtime.broadcast_changes payload). */
export type Patch = {
  table: string;
  operation: "INSERT" | "UPDATE" | "DELETE";
  record?: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
};
