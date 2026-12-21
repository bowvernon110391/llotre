-- Share link rules (rolled back). Uses the local test users/board.
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/share_links.sql
begin;

create or replace function pg_temp.as_user(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.email = $1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- a fresh board owned by tester, plus a joiner user
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'joiner1@example.com', '{}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d2', 'joiner2@example.com', '{}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d3', 'pending@example.com', '{}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d4', 'pending2@example.com', '{}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d5', 'rejected@example.com', '{}', 'authenticated', 'authenticated');
update public.profiles set status = 'rejected' where email = 'rejected@example.com';
update public.profiles set status = 'approved' where email in ('joiner1@example.com', 'joiner2@example.com');

select pg_temp.as_user('tester@example.com');
insert into public.boards (id, title) values ('10000000-0000-0000-0000-0000000000aa', 'Share test');

-- bad options rejected
do $$ begin
  begin perform public.rotate_share_link('10000000-0000-0000-0000-0000000000aa', 5, null);
    raise exception 'FAIL: 5h accepted';
  exception when invalid_parameter_value then raise notice 'OK: bad expiry rejected'; end;
end $$;

-- 1 day, max 1 use
create temp table t(token text) on commit drop;
grant all on t to authenticated;
insert into t select public.rotate_share_link('10000000-0000-0000-0000-0000000000aa', 24, 1);
reset role;

-- non-owner can't rotate
select pg_temp.as_user('joiner1@example.com');
do $$ begin
  begin perform public.rotate_share_link('10000000-0000-0000-0000-0000000000aa', 24, null);
    raise exception 'FAIL: non-owner rotated';
  exception when insufficient_privilege then raise notice 'OK: non-owner cannot rotate'; end;
end $$;

-- preview + join (uses 1/1)
select status from public.share_link_info((select token from t));
select result from public.join_board_by_link((select token from t));
reset role;

-- second user: used up
select pg_temp.as_user('joiner2@example.com');
select status from public.share_link_info((select token from t));
do $$ begin
  begin perform public.join_board_by_link((select token from t));
    raise exception 'FAIL: joined past limit';
  exception when no_data_found then raise notice 'OK: used up -> %', sqlerrm; end;
end $$;
reset role;

-- joiner1 re-using the link: already_member, no use consumed
select pg_temp.as_user('joiner1@example.com');
select result from public.join_board_by_link((select token from t));
reset role;

-- expire it: unlimited link whose time ran out
update public.board_share_links set max_uses = null, expires_at = now() - interval '1 minute'
where board_id = '10000000-0000-0000-0000-0000000000aa';
select pg_temp.as_user('joiner2@example.com');
select status from public.share_link_info((select token from t));
do $$ begin
  begin perform public.join_board_by_link((select token from t));
    raise exception 'FAIL: joined expired link';
  exception when no_data_found then raise notice 'OK: expired -> %', sqlerrm; end;
end $$;
reset role;

-- reset gives a new working token; old one is dead
select pg_temp.as_user('tester@example.com');
create temp table t2(token text) on commit drop;
grant all on t2 to authenticated;
insert into t2 select public.rotate_share_link('10000000-0000-0000-0000-0000000000aa', 1, null);
reset role;
select pg_temp.as_user('joiner2@example.com');
select count(*) as old_token_rows from public.share_link_info((select token from t));
select result from public.join_board_by_link((select token from t2));
reset role;

-- auto-approve settings are admin-only
select pg_temp.as_user('joiner1@example.com');
select public.auto_approve_enabled() as auto_approve_visible_to_members;
do $$ begin
  begin perform public.set_app_setting('auto_approve_share_links', 'off');
    raise exception 'FAIL: member changed setting';
  exception when insufficient_privilege then raise notice 'OK: member cannot change settings'; end;
  begin perform public.get_app_settings();
    raise exception 'FAIL: member read settings';
  exception when insufficient_privilege then raise notice 'OK: member cannot read settings'; end;
end $$;
reset role;
update app_private.settings set value = 'off' where key = 'auto_approve_share_links';

-- auto-approve OFF -> pending user: queued as invite, consumes a use
select pg_temp.as_user('pending@example.com');
select result from public.join_board_by_link((select token from t2));
reset role;
select use_count, max_uses from public.board_share_links where board_id = '10000000-0000-0000-0000-0000000000aa';
select email from public.board_invites where board_id = '10000000-0000-0000-0000-0000000000aa' and accepted_at is null;

-- auto-approve ON -> pending user approved + member at once
update app_private.settings set value = 'on' where key = 'auto_approve_share_links';
select pg_temp.as_user('pending2@example.com');
select result from public.join_board_by_link((select token from t2));
reset role;
select p.status, exists (select 1 from public.board_members m where m.user_id = p.id
  and m.board_id = '10000000-0000-0000-0000-0000000000aa') as is_member
from public.profiles p where p.email = 'pending2@example.com';

-- queued pending user re-uses link with auto-approve ON: approved, invite accepted, no extra use
select pg_temp.as_user('pending@example.com');
select result from public.join_board_by_link((select token from t2));
reset role;
select use_count from public.board_share_links where board_id = '10000000-0000-0000-0000-0000000000aa';

-- rejected stays rejected
select pg_temp.as_user('rejected@example.com');
do $$ begin
  begin perform public.join_board_by_link((select token from t2));
    raise exception 'FAIL: rejected user joined';
  exception when insufficient_privilege then raise notice 'OK: rejected -> %', sqlerrm; end;
end $$;
reset role;

rollback;
