-- Auto-approve: a pending user who joins through a valid share link is approved
-- on the spot (admin toggle, default on). Signups that don't come through a
-- link stay pending; rejected users stay rejected.

insert into app_private.settings (key, value)
values ('auto_approve_share_links', 'on')
on conflict (key) do nothing;

create or replace function app_private.auto_approve_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select value = 'on' from app_private.settings where key = 'auto_approve_share_links'), false)
$$;

-- Admin: read the toggleable settings (never exposes admin_email etc.).
create or replace function public.get_app_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return jsonb_build_object('auto_approve_share_links', app_private.auto_approve_on());
end $$;

-- Admin: change a whitelisted setting.
create or replace function public.set_app_setting(p_key text, p_value text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_key <> 'auto_approve_share_links' or p_value not in ('on', 'off') then
    raise exception 'unknown setting' using errcode = '22023';
  end if;
  insert into app_private.settings (key, value) values (p_key, p_value)
  on conflict (key) do update set value = excluded.value;
end $$;

-- Any signed-in user: is auto-approve on? (join page wording only)
create or replace function public.auto_approve_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.auto_approve_on()
$$;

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

  if v_profile.status = 'pending' and app_private.auto_approve_on() then
    -- profiles_approved trigger also accepts any invites queued earlier
    update public.profiles p set status = 'approved', reviewed_at = now() where p.id = v_uid;
    insert into public.board_members as bm (board_id, user_id, role)
    values (v_link.board_id, v_uid, 'editor')
    on conflict do nothing;
    if found then
      update public.board_share_links l set use_count = l.use_count + 1 where l.board_id = v_link.board_id;
    end if;
    return query select v_link.board_id, 'approved'::text;
  elsif v_profile.status = 'approved' then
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

revoke all on function app_private.auto_approve_on() from public, anon;
revoke all on function public.get_app_settings() from public, anon;
revoke all on function public.set_app_setting(text, text) from public, anon;
revoke all on function public.auto_approve_enabled() from public, anon;
grant execute on function app_private.auto_approve_on() to authenticated, service_role;
grant execute on function public.get_app_settings() to authenticated;
grant execute on function public.set_app_setting(text, text) to authenticated;
grant execute on function public.auto_approve_enabled() to authenticated;
