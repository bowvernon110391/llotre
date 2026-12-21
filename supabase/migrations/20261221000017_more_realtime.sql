-- More live sync. Payload shape matches realtime.broadcast_changes ({ table, operation, record, old_record })
-- so clients can treat every message the same way.
--
--   user:{uid}   <- board_members (rows for uid)          : /boards list (added / removed / board deleted)
--                <- boards UPDATE (fan-out to members)    : /boards list titles/backgrounds, signal only {id}
--                <- board_stars (rows for uid)            : stars across tabs/devices
--   board:{id}   <- board_invites, board_share_links      : SIGNAL ONLY ({ board_id }), clients refetch via RLS
--                                                          (admins can read board topics; don't leak emails/tokens)
--                <- profiles UPDATE (fan-out to boards)   : name/avatar of members, safe columns only

create or replace function app_private.rt_send(p_topic text, p_table text, p_op text, p_record jsonb, p_old jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(
    jsonb_build_object('table', p_table, 'operation', p_op, 'record', p_record, 'old_record', p_old),
    p_op, p_topic, true);
end $$;

-- board_members -> user:{user_id}
create or replace function app_private.rt_board_members_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.board_members := coalesce(new, old);
begin
  perform app_private.rt_send('user:' || r.user_id::text, 'board_members', tg_op,
    case when tg_op = 'DELETE' then null else jsonb_build_object('board_id', r.board_id, 'user_id', r.user_id) end,
    jsonb_build_object('board_id', r.board_id, 'user_id', r.user_id));
  return null;
end $$;

create trigger board_members_user_broadcast after insert or delete on public.board_members
  for each row execute function app_private.rt_board_members_user();

-- boards UPDATE -> every member's user channel (signal: id only)
create or replace function app_private.rt_boards_users()
returns trigger language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  if new.title is not distinct from old.title
     and new.background is not distinct from old.background
     and new.archived_at is not distinct from old.archived_at then
    return null;
  end if;
  for m in select user_id from public.board_members where board_id = new.id loop
    perform app_private.rt_send('user:' || m.user_id::text, 'boards', 'UPDATE', jsonb_build_object('id', new.id), null);
  end loop;
  return null;
end $$;

create trigger boards_users_broadcast after update on public.boards
  for each row execute function app_private.rt_boards_users();

-- board_stars -> user:{user_id}
create or replace function app_private.rt_board_stars()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.board_stars := coalesce(new, old);
begin
  perform app_private.rt_send('user:' || r.user_id::text, 'board_stars', tg_op,
    case when tg_op = 'DELETE' then null else jsonb_build_object('board_id', r.board_id, 'user_id', r.user_id) end,
    jsonb_build_object('board_id', r.board_id, 'user_id', r.user_id));
  return null;
end $$;

create trigger board_stars_broadcast after insert or delete on public.board_stars
  for each row execute function app_private.rt_board_stars();

-- board_invites / board_share_links -> board:{id} (signal only)
create or replace function app_private.rt_board_signal()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_board uuid := coalesce(new.board_id, old.board_id);
begin
  perform app_private.rt_send('board:' || v_board::text, tg_table_name, tg_op,
    jsonb_build_object('board_id', v_board), jsonb_build_object('board_id', v_board));
  return null;
end $$;

create trigger board_invites_broadcast after insert or update or delete on public.board_invites
  for each row execute function app_private.rt_board_signal();
create trigger board_share_links_broadcast after insert or update or delete on public.board_share_links
  for each row execute function app_private.rt_board_signal();

-- profiles name/avatar -> every board the user is on
create or replace function app_private.rt_profiles_boards()
returns trigger language plpgsql security definer set search_path = '' as $$
declare m record; v_rec jsonb;
begin
  if new.full_name is not distinct from old.full_name and new.avatar_url is not distinct from old.avatar_url then
    return null;
  end if;
  v_rec := jsonb_build_object('id', new.id, 'email', new.email, 'full_name', new.full_name, 'avatar_url', new.avatar_url);
  for m in select board_id from public.board_members where user_id = new.id loop
    perform app_private.rt_send('board:' || m.board_id::text, 'profiles', 'UPDATE', v_rec, null);
  end loop;
  return null;
end $$;

create trigger profiles_boards_broadcast after update on public.profiles
  for each row execute function app_private.rt_profiles_boards();

revoke all on function app_private.rt_send(text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function app_private.rt_board_members_user() from public, anon;
revoke all on function app_private.rt_boards_users() from public, anon;
revoke all on function app_private.rt_board_stars() from public, anon;
revoke all on function app_private.rt_board_signal() from public, anon;
revoke all on function app_private.rt_profiles_boards() from public, anon;
