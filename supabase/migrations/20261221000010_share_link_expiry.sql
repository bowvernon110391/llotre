-- Share links: fixed expiry (1h / 1d / 7d) + optional use limit (1 / 5 / 10 / 25).
-- A link is valid while now() < expires_at and (max_uses is null or use_count < max_uses).
-- Reset = new token + fresh expiry + use_count 0. Turn off = delete.

alter table public.board_share_links
  add column expires_at timestamptz not null default now() + interval '7 days',
  add column max_uses integer check (max_uses is null or max_uses > 0),
  add column use_count integer not null default 0;

-- Signature changes: drop old versions.
drop function if exists public.rotate_share_link(uuid);
drop function if exists public.share_link_info(text);

create or replace function public.rotate_share_link(p_board uuid, p_hours integer default 168, p_max_uses integer default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text := replace(replace(rtrim(encode(extensions.gen_random_bytes(18), 'base64'), '='), '+', '-'), '/', '_');
begin
  if not app_private.is_board_owner(p_board) then
    raise exception 'only the board owner can manage the share link' using errcode = '42501';
  end if;
  if p_hours not in (1, 24, 168) then
    raise exception 'expiry must be 1 hour, 1 day or 7 days' using errcode = '22023';
  end if;
  if p_max_uses is not null and p_max_uses not in (1, 5, 10, 25) then
    raise exception 'use limit must be 1, 5, 10, 25 or none' using errcode = '22023';
  end if;

  insert into public.board_share_links (board_id, token, created_by, created_at, expires_at, max_uses, use_count)
  values (p_board, v_token, (select auth.uid()), now(), now() + make_interval(hours => p_hours), p_max_uses, 0)
  on conflict (board_id) do update set
    token = excluded.token,
    created_by = excluded.created_by,
    created_at = excluded.created_at,
    expires_at = excluded.expires_at,
    max_uses = excluded.max_uses,
    use_count = 0;
  return v_token;
end $$;

-- Preview for the /join page. status: 'ok' | 'expired' | 'used_up'. No row = unknown/turned off.
create or replace function public.share_link_info(p_token text)
returns table (board_id uuid, title text, background text, already_member boolean, status text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.id, b.title, b.background,
         exists (select 1 from public.board_members m where m.board_id = b.id and m.user_id = (select auth.uid())),
         case
           when l.expires_at <= now() then 'expired'
           when l.max_uses is not null and l.use_count >= l.max_uses then 'used_up'
           else 'ok'
         end,
         l.expires_at
  from public.board_share_links l
  join public.boards b on b.id = l.board_id
  where l.token = p_token and (select auth.uid()) is not null;
$$;

create or replace function public.join_board_by_link(p_token text)
returns table (board_id uuid, result text)
language plpgsql security definer set search_path = '' as $$
declare
  v_link public.board_share_links;
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- lock the row so concurrent joins can't exceed max_uses
  select * into v_link from public.board_share_links l where l.token = p_token for update;
  if v_link.board_id is null then
    raise exception 'this share link is invalid or has been turned off' using errcode = 'P0002';
  end if;

  -- existing members just go in (doesn't consume a use, works even if expired)
  if exists (select 1 from public.board_members m where m.board_id = v_link.board_id and m.user_id = v_uid) then
    return query select v_link.board_id, 'already_member'::text;
    return;
  end if;

  if v_link.expires_at <= now() then
    raise exception 'this share link has expired' using errcode = 'P0002';
  end if;
  if v_link.max_uses is not null and v_link.use_count >= v_link.max_uses then
    raise exception 'this share link has reached its use limit' using errcode = 'P0002';
  end if;

  select * into v_profile from public.profiles where id = v_uid;

  if v_profile.status = 'approved' then
    insert into public.board_members (board_id, user_id, role) values (v_link.board_id, v_uid, 'editor');
    update public.board_share_links set use_count = use_count + 1 where board_id = v_link.board_id;
    return query select v_link.board_id, 'joined'::text;
  elsif v_profile.status = 'pending' then
    insert into public.board_invites (board_id, email, role, invited_by)
    values (v_link.board_id, v_profile.email, 'editor', v_link.created_by)
    on conflict (board_id, email) do nothing;
    if found then
      update public.board_share_links set use_count = use_count + 1 where board_id = v_link.board_id;
    end if;
    return query select v_link.board_id, 'queued'::text;
  else
    raise exception 'your account was not approved' using errcode = '42501';
  end if;
end $$;

-- Housekeeping: drop links that expired more than a day ago.
select cron.schedule(
  'kangbang-expired-share-links',
  '17 * * * *',
  $$delete from public.board_share_links where expires_at < now() - interval '1 day'$$
);

revoke all on function public.rotate_share_link(uuid, integer, integer) from public, anon;
revoke all on function public.share_link_info(text) from public, anon;
grant execute on function public.rotate_share_link(uuid, integer, integer) to authenticated;
grant execute on function public.share_link_info(text) to authenticated;
