-- Migration 000017 live-sync triggers (rolled back): checks the messages land in realtime.messages
-- on the right topics with signal-only payloads where required.
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/more_realtime.sql
begin;

create or replace function pg_temp.as_user(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.email = $1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

create or replace function pg_temp.expect(p_topic text, p_table text, p_op text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  select payload into v from realtime.messages
  where topic = p_topic and payload->>'table' = p_table and payload->>'operation' = p_op
  order by inserted_at desc, id desc limit 1;
  if v is null then raise exception 'FAIL: no % % on %', p_op, p_table, p_topic; end if;
  raise notice 'OK: % % on %', p_op, p_table, p_topic;
  return v;
end $$;

create temp table ids as
  select (select id from public.profiles where email = 'tester@example.com') as t1,
         (select id from public.profiles where email = 'tester2@example.com') as t2;
grant select on ids to authenticated;

select pg_temp.as_user('tester@example.com');
insert into public.boards (id, title) values ('10000000-0000-0000-0000-0000000000b7', 'RT more');

reset role;
-- owner membership (trigger) -> user channel
select pg_temp.expect('user:' || (select t1 from ids), 'board_members', 'INSERT');

-- add tester2 -> tester2's user channel
insert into public.board_members (board_id, user_id, role) values ('10000000-0000-0000-0000-0000000000b7', (select t2 from ids), 'editor');
select pg_temp.expect('user:' || (select t2 from ids), 'board_members', 'INSERT');

-- rename -> both members, id only
select pg_temp.as_user('tester@example.com');
update public.boards set title = 'RT more 2' where id = '10000000-0000-0000-0000-0000000000b7';
reset role;
do $$ declare v jsonb := pg_temp.expect('user:' || (select t2 from ids), 'boards', 'UPDATE');
begin
  if v->'record' <> jsonb_build_object('id', '10000000-0000-0000-0000-0000000000b7') then raise exception 'FAIL: boards payload leaks %', v; end if;
end $$;
select pg_temp.expect('user:' || (select t1 from ids), 'boards', 'UPDATE');

-- star -> own user channel only
select pg_temp.as_user('tester2@example.com');
insert into public.board_stars (board_id) values ('10000000-0000-0000-0000-0000000000b7');
delete from public.board_stars where board_id = '10000000-0000-0000-0000-0000000000b7';
reset role;
select pg_temp.expect('user:' || (select t2 from ids), 'board_stars', 'INSERT');
select pg_temp.expect('user:' || (select t2 from ids), 'board_stars', 'DELETE');
do $$ begin
  if exists (select 1 from realtime.messages where topic = 'user:' || (select t1 from ids) and payload->>'table' = 'board_stars'
             and payload->'old_record'->>'board_id' = '10000000-0000-0000-0000-0000000000b7') then
    raise exception 'FAIL: star leaked to another user';
  end if;
  raise notice 'OK: star only on own channel';
end $$;

-- invite + share link -> board channel, signal only
select pg_temp.as_user('tester@example.com');
insert into public.board_invites (board_id, email) values ('10000000-0000-0000-0000-0000000000b7', 'someone@example.com');
select public.rotate_share_link('10000000-0000-0000-0000-0000000000b7', 24, null);
reset role;
do $$ declare v jsonb;
begin
  v := pg_temp.expect('board:10000000-0000-0000-0000-0000000000b7', 'board_invites', 'INSERT');
  if v::text like '%someone@%' then raise exception 'FAIL: invite email leaked %', v; end if;
  v := pg_temp.expect('board:10000000-0000-0000-0000-0000000000b7', 'board_share_links', 'INSERT');
  if v->'record' ? 'token' then raise exception 'FAIL: token leaked %', v; end if;
end $$;

-- profile rename -> every board of that user, safe columns only
select pg_temp.as_user('tester2@example.com');
update public.profiles set full_name = 'Second Tester (renamed)' where id = (select t2 from ids);
reset role;
do $$ declare v jsonb := pg_temp.expect('board:10000000-0000-0000-0000-0000000000b7', 'profiles', 'UPDATE');
begin
  if v->'record'->>'full_name' <> 'Second Tester (renamed)' or v->'record' ? 'role' or v->'record' ? 'status' then
    raise exception 'FAIL: profile payload %', v;
  end if;
end $$;

-- removing a member -> their user channel gets DELETE
delete from public.board_members where board_id = '10000000-0000-0000-0000-0000000000b7' and user_id = (select t2 from ids);
select pg_temp.expect('user:' || (select t2 from ids), 'board_members', 'DELETE');

-- board delete -> cascade removes owner membership -> owner's user channel
select pg_temp.as_user('tester@example.com');
delete from public.boards where id = '10000000-0000-0000-0000-0000000000b7';
reset role;
do $$ begin
  if not exists (select 1 from realtime.messages where topic = 'user:' || (select t1 from ids) and payload->>'table' = 'board_members'
                 and payload->>'operation' = 'DELETE' and payload->'old_record'->>'board_id' = '10000000-0000-0000-0000-0000000000b7') then
    raise exception 'FAIL: board delete did not reach owner';
  end if;
  raise notice 'OK: board delete -> owner user channel';
end $$;

rollback;
