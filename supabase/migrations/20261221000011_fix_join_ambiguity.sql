-- Fix: "column reference board_id is ambiguous" in join_board_by_link
-- (the OUT column board_id clashed with table columns in the use_count updates).
create or replace function public.join_board_by_link(p_token text)
returns table (board_id uuid, result text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_link public.board_share_links;
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into v_link from public.board_share_links l where l.token = p_token for update;
  if v_link.board_id is null then
    raise exception 'this share link is invalid or has been turned off' using errcode = 'P0002';
  end if;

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
    insert into public.board_members as bm (board_id, user_id, role) values (v_link.board_id, v_uid, 'editor');
    update public.board_share_links l set use_count = l.use_count + 1 where l.board_id = v_link.board_id;
    return query select v_link.board_id, 'joined'::text;
  elsif v_profile.status = 'pending' then
    insert into public.board_invites as bi (board_id, email, role, invited_by)
    values (v_link.board_id, v_profile.email, 'editor', v_link.created_by)
    on conflict (board_id, email) do nothing;
    if found then
      update public.board_share_links l set use_count = l.use_count + 1 where l.board_id = v_link.board_id;
    end if;
    return query select v_link.board_id, 'queued'::text;
  else
    raise exception 'your account was not approved' using errcode = '42501';
  end if;
end $$;
