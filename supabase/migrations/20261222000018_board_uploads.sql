-- Uploaded board backgrounds (image / GIF / Lottie) + per-account motion switch.
--
-- Files are written by POST /api/backgrounds (service role insert). Triggers keep a small
-- summary on boards.background_upload ({ id, kind, animated }) so the normal boards row
-- (snapshot, realtime broadcast, grids) carries everything clients need to render it.
-- One upload per board: inserting a new one removes the previous row (and its files).

create table public.board_backgrounds (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  uploader_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('image', 'lottie')),
  animated boolean not null default false,
  stored_name text not null unique check (stored_name ~ '^[0-9a-f-]{36}(\.[a-z0-9]{1,10})?$'),
  still_name text unique check (still_name ~ '^[0-9a-f-]{36}(\.[a-z0-9]{1,10})?$'),
  mime text not null check (char_length(mime) <= 100),
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now()
);
create index board_backgrounds_board_idx on public.board_backgrounds (board_id);

alter table public.board_backgrounds enable row level security;
revoke all on public.board_backgrounds from anon, authenticated;
grant select, delete on public.board_backgrounds to authenticated;
grant select, insert, update, delete on public.board_backgrounds to service_role;

create policy board_backgrounds_select on public.board_backgrounds for select to authenticated
  using (app_private.is_board_member(board_id) or app_private.is_admin());
create policy board_backgrounds_delete on public.board_backgrounds for delete to authenticated
  using (app_private.is_board_member(board_id));

alter table public.boards
  add column background_upload jsonb,
  add column background_dim smallint not null default 20 check (background_dim between 0 and 80);
-- background_upload is deliberately not granted: only the triggers below write it
grant update (background_dim) on public.boards to authenticated;

-- INSERT on boards is a table-wide grant, so drop any client-supplied summary
create or replace function app_private.boards_clear_upload()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.background_upload := null;
  return new;
end $$;
create trigger boards_clear_upload before insert on public.boards
  for each row execute function app_private.boards_clear_upload();

create or replace function app_private.on_board_background_added()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- the boards row lock serializes concurrent uploads for the same board
  update public.boards
    set background_upload = jsonb_build_object('id', new.id, 'kind', new.kind, 'animated', new.animated)
    where id = new.board_id;
  delete from public.board_backgrounds where board_id = new.board_id and id <> new.id;
  return null;
end $$;
create trigger board_backgrounds_added after insert on public.board_backgrounds
  for each row execute function app_private.on_board_background_added();

create or replace function app_private.on_board_background_deleted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app_private.deleted_files (stored_name)
    select n from unnest(array[old.stored_name, old.still_name]) n where n is not null
    on conflict do nothing;
  update public.boards set background_upload = null
    where id = old.board_id and background_upload->>'id' = old.id::text;
  return null;
end $$;
create trigger board_backgrounds_deleted after delete on public.board_backgrounds
  for each row execute function app_private.on_board_background_deleted();

-- /boards list: also signal members when the upload changes
create or replace function app_private.rt_boards_users()
returns trigger language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  if new.title is not distinct from old.title
     and new.background is not distinct from old.background
     and new.background_upload is not distinct from old.background_upload
     and new.archived_at is not distinct from old.archived_at then
    return null;
  end if;
  for m in select user_id from public.board_members where board_id = new.id loop
    perform app_private.rt_send('user:' || m.user_id::text, 'boards', 'UPDATE', jsonb_build_object('id', new.id), null);
  end loop;
  return null;
end $$;

-- Per-account motion switch (rt_profiles_boards only fires for name/avatar changes)
alter table public.profiles add column animate_backgrounds boolean not null default true;
grant update (animate_backgrounds) on public.profiles to authenticated;

revoke all on function app_private.boards_clear_upload() from public, anon;
revoke all on function app_private.on_board_background_added() from public, anon;
revoke all on function app_private.on_board_background_deleted() from public, anon;
revoke all on function app_private.rt_boards_users() from public, anon;
