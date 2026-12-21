-- Deleting a (rejected) user who is a member with comments/attachments cascades cleanly (rolled back).
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/delete_user.sql
begin;

create or replace function pg_temp.as_user(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.email = $1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'gone@example.com', 'authenticated', 'authenticated');
update public.profiles set status = 'approved' where email = 'gone@example.com';

select pg_temp.as_user('tester@example.com');
insert into public.boards (id, title) values ('10000000-0000-0000-0000-0000000000d1', 'Delete test');
insert into public.lists (id, board_id, title, position) values ('20000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'L', 'a0');
insert into public.cards (id, list_id, title, position) values ('30000000-0000-0000-0000-0000000000d1', '20000000-0000-0000-0000-0000000000d1', 'C', 'a0');
reset role;

insert into public.board_members (board_id, user_id, role) values ('10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', 'editor');
select pg_temp.as_user('gone@example.com');
insert into public.comments (card_id, body) values ('30000000-0000-0000-0000-0000000000d1', 'bye');
insert into public.card_members (card_id, user_id) values ('30000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1');
reset role;
insert into public.attachments (card_id, uploader_id, filename, stored_name, mime, size_bytes)
  values ('30000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', 'f.txt', '00000000-0000-0000-0000-0000000000d1.txt', 'text/plain', 1);

update public.profiles set status = 'rejected' where email = 'gone@example.com';
-- GoTrue's admin delete runs without JWT claims (auth.uid() is null)
select set_config('request.jwt.claims', '', true);
delete from auth.users where id = '00000000-0000-0000-0000-0000000000d1';

do $$ begin
  if exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000d1') then raise exception 'FAIL: profile kept'; end if;
  if exists (select 1 from public.board_members where user_id = '00000000-0000-0000-0000-0000000000d1') then raise exception 'FAIL: membership kept'; end if;
  if exists (select 1 from public.comments where board_id = '10000000-0000-0000-0000-0000000000d1') then raise exception 'FAIL: comment kept'; end if;
  if exists (select 1 from public.attachments where board_id = '10000000-0000-0000-0000-0000000000d1') then raise exception 'FAIL: attachment kept'; end if;
  if not exists (select 1 from app_private.deleted_files where stored_name = '00000000-0000-0000-0000-0000000000d1.txt') then raise exception 'FAIL: file not queued for cleanup'; end if;
  if not exists (select 1 from public.cards where id = '30000000-0000-0000-0000-0000000000d1') then raise exception 'FAIL: card lost'; end if;
  raise notice 'OK: user delete cascades';
end $$;

rollback;
