-- Uploaded board backgrounds (rolled back). Needs tester@ and tester2@example.com locally.
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/board_uploads.sql
begin;

create or replace function pg_temp.as_user(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.email = $1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- client-supplied summary is dropped on insert
select pg_temp.as_user('tester@example.com');
insert into public.boards (id, title, background_upload)
  values ('10000000-0000-0000-0000-0000000000b6', 'Upload test', '{"id":"x","kind":"image","animated":true}');
do $$ begin
  if (select background_upload from public.boards where id = '10000000-0000-0000-0000-0000000000b6') is not null then raise exception 'FAIL: forged summary kept'; end if;
  begin
    update public.boards set background_upload = '{}' where id = '10000000-0000-0000-0000-0000000000b6';
    raise exception 'FAIL: client wrote background_upload';
  exception when insufficient_privilege then raise notice 'OK: summary is trigger-only'; end;
  begin
    insert into public.board_backgrounds (board_id, kind, stored_name, mime, size_bytes)
      values ('10000000-0000-0000-0000-0000000000b6', 'image', gen_random_uuid()::text, 'image/webp', 1);
    raise exception 'FAIL: client inserted upload';
  exception when insufficient_privilege then raise notice 'OK: client insert rejected'; end;
end $$;
update public.boards set background_dim = 50 where id = '10000000-0000-0000-0000-0000000000b6';
update public.profiles set animate_backgrounds = false where email = 'tester@example.com';

-- two uploads: the second replaces the first and queues both of its files
reset role;
insert into public.board_backgrounds (id, board_id, kind, animated, stored_name, still_name, mime, size_bytes) values
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b6', 'image', true,
   '50000000-0000-0000-0000-0000000000b1.gif', '50000000-0000-0000-0000-0000000000b2.webp', 'image/gif', 1);
insert into public.board_backgrounds (id, board_id, kind, animated, stored_name, mime, size_bytes) values
  ('40000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b6', 'lottie', true,
   '50000000-0000-0000-0000-0000000000b3.json', 'application/json', 1);
do $$ begin
  if (select background_upload->>'id' from public.boards where id = '10000000-0000-0000-0000-0000000000b6') <> '40000000-0000-0000-0000-0000000000b2' then raise exception 'FAIL: summary not updated'; end if;
  if (select count(*) from public.board_backgrounds where board_id = '10000000-0000-0000-0000-0000000000b6') <> 1 then raise exception 'FAIL: old upload kept'; end if;
  if (select count(*) from app_private.deleted_files where stored_name like '50000000-0000-0000-0000-0000000000b%') <> 2 then raise exception 'FAIL: old files not queued'; end if;
  raise notice 'OK: replace';
end $$;

-- non-member: cannot see or remove
select pg_temp.as_user('tester2@example.com');
delete from public.board_backgrounds where id = '40000000-0000-0000-0000-0000000000b2';
do $$ begin
  if exists (select 1 from public.board_backgrounds where id = '40000000-0000-0000-0000-0000000000b2') then raise exception 'FAIL: non-member sees upload'; end if;
end $$;

select pg_temp.as_user('tester@example.com');
do $$ begin
  if not exists (select 1 from public.board_backgrounds where id = '40000000-0000-0000-0000-0000000000b2') then raise exception 'FAIL: non-member deleted upload'; end if;
  raise notice 'OK: non-member blocked';
end $$;
delete from public.board_backgrounds where id = '40000000-0000-0000-0000-0000000000b2';
do $$ begin
  if (select background_upload from public.boards where id = '10000000-0000-0000-0000-0000000000b6') is not null then raise exception 'FAIL: summary not cleared'; end if;
  raise notice 'OK: member removes upload';
end $$;

-- deleting a board with an upload queues its file
reset role;
insert into public.board_backgrounds (board_id, kind, stored_name, mime, size_bytes) values
  ('10000000-0000-0000-0000-0000000000b6', 'image', '50000000-0000-0000-0000-0000000000b4.webp', 'image/webp', 1);
select set_config('request.jwt.claims', '', true);
delete from public.boards where id = '10000000-0000-0000-0000-0000000000b6';
do $$ begin
  if not exists (select 1 from app_private.deleted_files where stored_name = '50000000-0000-0000-0000-0000000000b4.webp') then raise exception 'FAIL: board delete left file'; end if;
  raise notice 'OK: board delete queues file';
end $$;

rollback;
