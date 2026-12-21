-- Board share links: /join/<token>. Owner creates / rotates / disables; any member can see it.
create table public.board_share_links (
  board_id uuid primary key references public.boards(id) on delete cascade,
  token text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.board_share_links enable row level security;
revoke all on public.board_share_links from anon;
revoke insert, update, delete on public.board_share_links from authenticated;

create policy board_share_links_select on public.board_share_links for select to authenticated
  using (app_private.is_board_member(board_id));

-- Owner: create or rotate the link. Returns the new token.
create or replace function public.rotate_share_link(p_board uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text := replace(replace(rtrim(encode(extensions.gen_random_bytes(18), 'base64'), '='), '+', '-'), '/', '_');
begin
  if not app_private.is_board_owner(p_board) then
    raise exception 'only the board owner can manage the share link' using errcode = '42501';
  end if;
  insert into public.board_share_links (board_id, token, created_by)
  values (p_board, v_token, (select auth.uid()))
  on conflict (board_id) do update set token = excluded.token, created_by = excluded.created_by, created_at = now();
  return v_token;
end $$;

-- Owner: turn the link off.
create or replace function public.disable_share_link(p_board uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_board_owner(p_board) then
    raise exception 'only the board owner can manage the share link' using errcode = '42501';
  end if;
  delete from public.board_share_links where board_id = p_board;
end $$;

-- Anyone signed in: preview a link (board title) without joining.
create or replace function public.share_link_info(p_token text)
returns table (board_id uuid, title text, background text, already_member boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, b.title, b.background,
         exists (select 1 from public.board_members m where m.board_id = b.id and m.user_id = (select auth.uid()))
  from public.board_share_links l
  join public.boards b on b.id = l.board_id
  where l.token = p_token and (select auth.uid()) is not null;
$$;

-- Join via link. Approved -> member now ('joined'/'already_member').
-- Pending -> queued as an email invite, auto-joins on approval ('queued').
create or replace function public.join_board_by_link(p_token text)
returns table (board_id uuid, result text)
language plpgsql security definer set search_path = '' as $$
declare
  v_board uuid;
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select l.board_id into v_board from public.board_share_links l where l.token = p_token;
  if v_board is null then
    raise exception 'this share link is invalid or has been turned off' using errcode = 'P0002';
  end if;
  select * into v_profile from public.profiles where id = v_uid;

  if exists (select 1 from public.board_members m where m.board_id = v_board and m.user_id = v_uid) then
    return query select v_board, 'already_member'::text;
  elsif v_profile.status = 'approved' then
    insert into public.board_members (board_id, user_id, role) values (v_board, v_uid, 'editor');
    return query select v_board, 'joined'::text;
  elsif v_profile.status = 'pending' then
    insert into public.board_invites (board_id, email, role, invited_by)
    values (v_board, v_profile.email, 'editor', (select created_by from public.board_share_links where board_id = v_board))
    on conflict (board_id, email) do nothing;
    return query select v_board, 'queued'::text;
  else
    raise exception 'your account was not approved' using errcode = '42501';
  end if;
end $$;

revoke all on function public.rotate_share_link(uuid) from public, anon;
revoke all on function public.disable_share_link(uuid) from public, anon;
revoke all on function public.share_link_info(text) from public, anon;
revoke all on function public.join_board_by_link(text) from public, anon;
grant execute on function public.rotate_share_link(uuid) to authenticated;
grant execute on function public.disable_share_link(uuid) to authenticated;
grant execute on function public.share_link_info(text) to authenticated;
grant execute on function public.join_board_by_link(text) to authenticated;
