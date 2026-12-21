-- KanGbang schema: tables, constraints, indexes.
-- Positions are fractional-index string keys (npm `fractional-indexing`), compared bytewise (collate "C").

create schema if not exists app_private;

-- Key/value settings that must not live in migrations (e.g. admin_email).
create table app_private.settings (
  key text primary key,
  value text not null
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  constraint profiles_email_lower check (email = lower(email))
);
create unique index profiles_email_key on public.profiles (email);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  background text not null default 'blue',
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index boards_owner_idx on public.boards (owner_id);

create table public.board_members (
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'editor' check (role in ('owner', 'editor')),
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);
create index board_members_user_idx on public.board_members (user_id);

create table public.board_invites (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  email text not null check (email = lower(email)),
  role text not null default 'editor' check (role in ('editor')),
  invited_by uuid default auth.uid() references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (board_id, email)
);
create index board_invites_email_idx on public.board_invites (email) where accepted_at is null;

create table public.board_stars (
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  position text collate "C" not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lists_board_pos_idx on public.lists (board_id, position);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade, -- denormalized (trigger)
  title text not null check (length(title) between 1 and 500),
  description text,
  position text collate "C" not null,
  cover_color text,
  cover_attachment_id uuid,
  due_date timestamptz,
  due_complete boolean not null default false,
  archived_at timestamptz,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cards_list_pos_idx on public.cards (list_id, position);
create index cards_board_idx on public.cards (board_id);
create index cards_due_idx on public.cards (due_date) where due_date is not null and not due_complete and archived_at is null;

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  name text,
  color text not null
);
create index labels_board_idx on public.labels (board_id);

create table public.card_labels (
  card_id uuid not null references public.cards(id) on delete cascade,
  label_id uuid not null references public.labels(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade, -- denormalized (trigger)
  primary key (card_id, label_id)
);
create index card_labels_board_idx on public.card_labels (board_id);

create table public.card_members (
  card_id uuid not null references public.cards(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade, -- denormalized (trigger)
  created_at timestamptz not null default now(),
  primary key (card_id, user_id)
);
create index card_members_board_idx on public.card_members (board_id);
create index card_members_user_idx on public.card_members (user_id);

create table public.checklists (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade, -- denormalized (trigger)
  title text not null default 'Checklist',
  position text collate "C" not null
);
create index checklists_card_idx on public.checklists (card_id, position);
create index checklists_board_idx on public.checklists (board_id);

create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.checklists(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade, -- denormalized (trigger)
  text text not null check (length(text) between 1 and 1000),
  completed boolean not null default false,
  position text collate "C" not null
);
create index checklist_items_cl_idx on public.checklist_items (checklist_id, position);
create index checklist_items_board_idx on public.checklist_items (board_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade, -- denormalized (trigger)
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index comments_card_idx on public.comments (card_id, created_at);
create index comments_board_idx on public.comments (board_id);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade, -- denormalized (trigger)
  uploader_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  filename text not null,
  stored_name text not null unique,
  mime text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  created_at timestamptz not null default now()
);
create index attachments_card_idx on public.attachments (card_id);

alter table public.cards
  add constraint cards_cover_attachment_fk
  foreign key (cover_attachment_id) references public.attachments(id) on delete set null;

-- Files whose attachment row was deleted; a cleanup job removes them from disk.
create table app_private.deleted_files (
  stored_name text primary key,
  deleted_at timestamptz not null default now()
);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  card_id uuid references public.cards(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activities_board_idx on public.activities (board_id, created_at desc);
create index activities_card_idx on public.activities (card_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
