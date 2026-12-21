-- Helper functions + grants + Row Level Security.
-- Helpers are SECURITY DEFINER (bypass RLS on the tables they read, avoiding recursion)
-- and live in app_private, which PostgREST does not expose.

grant usage on schema app_private to authenticated, service_role;

create or replace function app_private.is_approved()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'approved'
  );
$$;

create or replace function app_private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'approved' and p.role = 'admin'
  );
$$;

create or replace function app_private.is_board_member(bid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.is_approved() and exists (
    select 1 from public.board_members m
    where m.board_id = bid and m.user_id = (select auth.uid())
  );
$$;

create or replace function app_private.is_board_owner(bid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.is_approved() and exists (
    select 1 from public.board_members m
    where m.board_id = bid and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

-- true if the current user shares at least one board with `uid`
create or replace function app_private.shares_board_with(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.is_approved() and exists (
    select 1 from public.board_members a
    join public.board_members b on b.board_id = a.board_id
    where a.user_id = (select auth.uid()) and b.user_id = uid
  );
$$;

revoke all on all functions in schema app_private from public, anon;
grant execute on all functions in schema app_private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Grants: anon gets nothing. authenticated gets table access gated by RLS,
-- with column-level UPDATE grants where some columns must stay immutable.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated;

revoke update on public.boards from authenticated;
grant update (title, background, archived_at) on public.boards to authenticated;

revoke update on public.board_members from authenticated;
revoke insert on public.board_members from authenticated; -- members are added via invites (trigger)
revoke update on public.board_invites from authenticated;

revoke update on public.comments from authenticated;
grant update (body) on public.comments to authenticated;

revoke update on public.attachments from authenticated;

revoke insert, update, delete on public.activities from authenticated;

revoke insert, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.boards          enable row level security;
alter table public.board_members   enable row level security;
alter table public.board_invites   enable row level security;
alter table public.board_stars     enable row level security;
alter table public.lists           enable row level security;
alter table public.cards           enable row level security;
alter table public.labels          enable row level security;
alter table public.card_labels     enable row level security;
alter table public.card_members    enable row level security;
alter table public.checklists      enable row level security;
alter table public.checklist_items enable row level security;
alter table public.comments        enable row level security;
alter table public.attachments     enable row level security;
alter table public.activities      enable row level security;
alter table public.notifications   enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or app_private.is_admin() or app_private.shares_board_with(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- boards
create policy boards_select on public.boards for select to authenticated
  -- owner_id clause lets `insert ... returning` see the row before the owner-membership trigger runs
  using (app_private.is_board_member(id) or (owner_id = (select auth.uid()) and app_private.is_approved()));
create policy boards_insert on public.boards for insert to authenticated
  with check (app_private.is_approved() and owner_id = (select auth.uid()));
create policy boards_update on public.boards for update to authenticated
  using (app_private.is_board_member(id)) with check (app_private.is_board_member(id));
create policy boards_delete on public.boards for delete to authenticated
  using (app_private.is_board_owner(id));

-- board_members
create policy board_members_select on public.board_members for select to authenticated
  using (app_private.is_board_member(board_id));
create policy board_members_delete on public.board_members for delete to authenticated
  using (
    role <> 'owner' and (
      app_private.is_board_owner(board_id)      -- owner removes someone
      or user_id = (select auth.uid())          -- member leaves
    )
  );

-- board_invites
create policy board_invites_select on public.board_invites for select to authenticated
  using (app_private.is_board_member(board_id));
create policy board_invites_insert on public.board_invites for insert to authenticated
  with check (app_private.is_board_owner(board_id));
create policy board_invites_delete on public.board_invites for delete to authenticated
  using (app_private.is_board_owner(board_id));

-- board_stars
create policy board_stars_all on public.board_stars for all to authenticated
  using (user_id = (select auth.uid()) and app_private.is_board_member(board_id))
  with check (user_id = (select auth.uid()) and app_private.is_board_member(board_id));

-- Board-scoped tables: any board member may read/write.
do $$
declare t text;
begin
  foreach t in array array['lists','cards','labels','card_labels','card_members','checklists','checklist_items']
  loop
    execute format(
      'create policy %1$s_member_all on public.%1$I for all to authenticated
         using (app_private.is_board_member(board_id))
         with check (app_private.is_board_member(board_id))', t);
  end loop;
end $$;

-- comments: members read & write; only the author edits/deletes
create policy comments_select on public.comments for select to authenticated
  using (app_private.is_board_member(board_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (app_private.is_board_member(board_id) and author_id = (select auth.uid()));
create policy comments_update on public.comments for update to authenticated
  using (author_id = (select auth.uid()) and app_private.is_board_member(board_id))
  with check (author_id = (select auth.uid()));
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = (select auth.uid()) and app_private.is_board_member(board_id));

-- attachments: metadata rows; files are handled by the Next.js route handler
create policy attachments_select on public.attachments for select to authenticated
  using (app_private.is_board_member(board_id));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (app_private.is_board_member(board_id) and uploader_id = (select auth.uid()));
create policy attachments_delete on public.attachments for delete to authenticated
  using (app_private.is_board_member(board_id));

-- activities: read-only for members (written by triggers)
create policy activities_select on public.activities for select to authenticated
  using (app_private.is_board_member(board_id));

-- notifications: own only
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
