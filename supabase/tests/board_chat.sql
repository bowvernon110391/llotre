-- Board chat (rolled back). Needs tester@ and tester2@example.com locally.
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/board_chat.sql
begin;

create or replace function pg_temp.as_user(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.email = $1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create or replace function pg_temp.uid(email text) returns uuid language sql security definer as $$
  select id from public.profiles p where p.email = $1;
$$;
-- runs a statement that must be refused
create or replace function pg_temp.refused(what text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'OK: % refused (%)', what, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % was allowed', what;
end $$;
create or replace function pg_temp.ok(what text, cond boolean) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', what; end if;
  raise notice 'OK: %', what;
end $$;

-- neither tester may be an admin for the non-member checks
update public.profiles set role = 'member' where email in ('tester@example.com', 'tester2@example.com');

select pg_temp.as_user('tester@example.com');
insert into public.boards (id, title) values
  ('10000000-0000-0000-0000-0000000000c1', 'Chat test'),
  ('10000000-0000-0000-0000-0000000000c2', 'Other board');
select public.chat_send('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000c1', 'before you joined');
select public.chat_send('60000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-0000000000c2', 'other room');

-- ---- non-member ------------------------------------------------------------
select pg_temp.as_user('tester2@example.com');
select pg_temp.ok('non-member gets no room', public.chat_room('10000000-0000-0000-0000-0000000000c1') is null);
select pg_temp.refused('non-member history', $$select public.chat_history('10000000-0000-0000-0000-0000000000c1')$$);
select pg_temp.refused('non-member send', $$select public.chat_send(gen_random_uuid(), '10000000-0000-0000-0000-0000000000c1', 'hi')$$);
select pg_temp.refused('non-member react', $$select public.chat_react('60000000-0000-0000-0000-000000000001', '👍', true)$$);
select pg_temp.refused('direct table read', $$select * from public.chat_messages$$);
select pg_temp.ok('non-member topic', not app_private.can_access_topic('chat:10000000-0000-0000-0000-0000000000c1'));

-- ---- admin peek: read, never write -----------------------------------------
reset role;
update public.profiles set role = 'admin' where email = 'tester2@example.com';
select pg_temp.as_user('tester2@example.com');
select pg_temp.ok('admin reads history', jsonb_array_length(public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages') = 1);
select pg_temp.ok('admin room is read-only', (public.chat_room('10000000-0000-0000-0000-0000000000c1')->>'can_write') = 'false');
select pg_temp.ok('admin receives but cannot send presence',
  app_private.admin_can_read_topic('chat:10000000-0000-0000-0000-0000000000c1')
  and not app_private.can_access_topic('chat:10000000-0000-0000-0000-0000000000c1'));
select pg_temp.refused('admin send', $$select public.chat_send(gen_random_uuid(), '10000000-0000-0000-0000-0000000000c1', 'hi')$$);
select pg_temp.refused('admin delete', $$select public.chat_delete('60000000-0000-0000-0000-000000000001')$$);
select pg_temp.refused('admin clear', $$select public.chat_clear('10000000-0000-0000-0000-0000000000c1')$$);
select public.chat_mark_read('10000000-0000-0000-0000-0000000000c1', 999999999);
reset role;
select pg_temp.ok('admin peek leaves no read marker', not exists (
  select 1 from public.chat_reads where board_id = '10000000-0000-0000-0000-0000000000c1' and user_id = pg_temp.uid('tester2@example.com')));
update public.profiles set role = 'member' where email = 'tester2@example.com';

-- ---- member ----------------------------------------------------------------
insert into public.board_members (board_id, user_id) values
  ('10000000-0000-0000-0000-0000000000c1', pg_temp.uid('tester2@example.com')),
  ('10000000-0000-0000-0000-0000000000c2', pg_temp.uid('tester2@example.com'));
select pg_temp.as_user('tester2@example.com');
create or replace function pg_temp.room() returns jsonb language sql as $$
  select r from jsonb_array_elements(public.chat_rooms()) r where r->>'board_id' = '10000000-0000-0000-0000-0000000000c1';
$$;
select pg_temp.ok('old history is not unread', (pg_temp.room()->>'unread') = '0');
select pg_temp.ok('new member sees history', jsonb_array_length(public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages') = 1);

select pg_temp.as_user('tester@example.com');
select public.chat_send('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c1',
  'hey @[Second](' || pg_temp.uid('tester2@example.com') || ')', '60000000-0000-0000-0000-000000000001');
select public.chat_send('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c1', 'retry');
select pg_temp.ok('retry does not post twice', jsonb_array_length(public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages') = 2);
select pg_temp.ok('own message is not unread', (pg_temp.room()->>'unread') = '0');
select pg_temp.refused('reply across boards', $$select public.chat_send(gen_random_uuid(), '10000000-0000-0000-0000-0000000000c1', 'x', '60000000-0000-0000-0000-0000000000f2')$$);
select pg_temp.refused('empty message', $$select public.chat_send(gen_random_uuid(), '10000000-0000-0000-0000-0000000000c1', E' \n ')$$);
select pg_temp.refused('too long', $$select public.chat_send(gen_random_uuid(), '10000000-0000-0000-0000-0000000000c1', repeat('x', 4001))$$);

select pg_temp.as_user('tester2@example.com');
select pg_temp.ok('unread + mention', (pg_temp.room()->>'unread') = '1' and (pg_temp.room()->>'mentioned') = 'true');
select pg_temp.ok('mention notification', (select count(*) from public.notifications where type = 'chat_mentioned' and payload->>'message_id' = '60000000-0000-0000-0000-000000000002') = 1);
select pg_temp.ok('reply quote', (public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages'->1->'reply'->>'excerpt') = 'before you joined');
select public.chat_mark_read('10000000-0000-0000-0000-0000000000c1', 999999999);
select pg_temp.ok('marked read', (pg_temp.room()->>'unread') = '0');

select pg_temp.refused('reusing someone else''s id', $$select public.chat_send('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c1', 'x')$$);
select pg_temp.refused('edit someone else''s message', $$select public.chat_edit('60000000-0000-0000-0000-000000000002', 'x')$$);
select pg_temp.refused('member deletes other''s message', $$select public.chat_delete('60000000-0000-0000-0000-000000000002')$$);
select pg_temp.refused('member clears', $$select public.chat_clear('10000000-0000-0000-0000-0000000000c1')$$);
select pg_temp.refused('member changes retention', $$select public.chat_set_retention('10000000-0000-0000-0000-0000000000c1', 30)$$);
select pg_temp.refused('member updates column', $$update public.boards set chat_retention_days = 30 where id = '10000000-0000-0000-0000-0000000000c1'$$);
select pg_temp.refused('text as reaction', $$select public.chat_react('60000000-0000-0000-0000-000000000002', 'lol', true)$$);

select public.chat_react('60000000-0000-0000-0000-000000000002', '👍', true);
select public.chat_react('60000000-0000-0000-0000-000000000002', '👍', true);
select pg_temp.ok('one reaction per person', jsonb_array_length(public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages'->1->'reactions'->0->'users') = 1);
select public.chat_react('60000000-0000-0000-0000-000000000002', '👍', false);
select pg_temp.ok('reaction removed', public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages'->1->'reactions' = '[]');

-- ---- files -----------------------------------------------------------------
reset role;
insert into public.chat_attachments (id, board_id, uploader_id, filename, stored_name, mime, size_bytes) values
  ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000c1', pg_temp.uid('tester2@example.com'), 'cat.gif', '80000000-0000-0000-0000-000000000001.gif', 'image/gif', 5),
  ('70000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c1', pg_temp.uid('tester2@example.com'), 'old.gif', '80000000-0000-0000-0000-000000000002.gif', 'image/gif', 5);
update public.chat_attachments set created_at = now() - interval '2 days' where id = '70000000-0000-0000-0000-000000000002';
select pg_temp.as_user('tester@example.com');
select pg_temp.ok('unsent file hidden from others', not exists (select 1 from public.chat_attachments));
select pg_temp.refused('sending someone else''s upload', $$select public.chat_send(gen_random_uuid(), '10000000-0000-0000-0000-0000000000c1', 'x', null, array['70000000-0000-0000-0000-000000000001']::uuid[])$$);
select pg_temp.as_user('tester2@example.com');
select public.chat_send('60000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000c1', '', null, array['70000000-0000-0000-0000-000000000001']::uuid[]);
select pg_temp.as_user('tester@example.com');
select pg_temp.ok('sent file visible', (select count(*) from public.chat_attachments) = 1);

-- ---- owner deletes a member's message --------------------------------------
select public.chat_delete('60000000-0000-0000-0000-000000000003');
select pg_temp.ok('placeholder stays', (public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages'->2->>'deleted_at') is not null);
reset role;
select pg_temp.ok('file queued', exists (select 1 from app_private.deleted_files where stored_name = '80000000-0000-0000-0000-000000000001.gif'));

-- ---- retention -------------------------------------------------------------
update public.chat_messages set created_at = now() - interval '100 days' where id = '60000000-0000-0000-0000-000000000001';
select pg_temp.as_user('tester@example.com');
select pg_temp.ok('preview counts', public.chat_retention_preview('10000000-0000-0000-0000-0000000000c1', 90) = 1);
select pg_temp.refused('odd retention value', $$select public.chat_set_retention('10000000-0000-0000-0000-0000000000c1', 7)$$);
select public.chat_set_retention('10000000-0000-0000-0000-0000000000c1', 90);
select pg_temp.ok('expired gone, newer kept', jsonb_array_length(public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages') = 2);
select pg_temp.ok('reply survives without quote', public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages'->0->'reply' = 'null');
reset role;
update public.chat_messages set created_at = now() - interval '91 days' where id = '60000000-0000-0000-0000-000000000002';
select app_private.chat_expire();
select pg_temp.ok('hourly job expires', not exists (select 1 from public.chat_messages where id = '60000000-0000-0000-0000-000000000002'));
select pg_temp.ok('its notification is gone', not exists (select 1 from public.notifications where payload->>'message_id' = '60000000-0000-0000-0000-000000000002'));
select pg_temp.ok('unsent upload removed', exists (select 1 from app_private.deleted_files where stored_name = '80000000-0000-0000-0000-000000000002.gif'));

-- ---- rate limit + clear ----------------------------------------------------
select pg_temp.as_user('tester2@example.com');
do $$ begin
  for i in 1..9 loop
    perform public.chat_send(gen_random_uuid(), '10000000-0000-0000-0000-0000000000c1', 'spam ' || i);
  end loop;
end $$;
select pg_temp.refused('11th message in 10 s', $$select public.chat_send(gen_random_uuid(), '10000000-0000-0000-0000-0000000000c1', 'x')$$);
select pg_temp.as_user('tester@example.com');
select pg_temp.ok('clear', public.chat_clear('10000000-0000-0000-0000-0000000000c1') = 10);
select pg_temp.ok('room is empty', public.chat_history('10000000-0000-0000-0000-0000000000c1')->'messages' = '[]');
select pg_temp.ok('other board untouched', jsonb_array_length(public.chat_history('10000000-0000-0000-0000-0000000000c2')->'messages') = 1);
select pg_temp.ok('clear is logged', exists (select 1 from public.activities where board_id = '10000000-0000-0000-0000-0000000000c1' and type = 'chat_cleared'));

-- ---- removed member --------------------------------------------------------
delete from public.board_members where board_id = '10000000-0000-0000-0000-0000000000c1' and user_id = pg_temp.uid('tester2@example.com');
select pg_temp.as_user('tester2@example.com');
select pg_temp.refused('removed member history', $$select public.chat_history('10000000-0000-0000-0000-0000000000c1')$$);

-- ---- board delete ----------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '', true);
delete from public.boards where id in ('10000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c2');
select pg_temp.ok('board delete cascades', not exists (select 1 from public.chat_messages where board_id::text like '10000000-0000-0000-0000-0000000000c%'));

rollback;
