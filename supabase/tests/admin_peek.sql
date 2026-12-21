-- Admin read-only peek (rolled back). Needs an approved admin + tester@example.com locally.
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/admin_peek.sql
begin;

create or replace function pg_temp.as_user(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.email = $1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create or replace function pg_temp.as_admin() returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.role = 'admin' and p.status = 'approved' limit 1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

select pg_temp.as_user('tester@example.com');
insert into public.boards (id, title) values ('10000000-0000-0000-0000-0000000000ad', 'Peek test');
insert into public.lists (id, board_id, title, position) values ('20000000-0000-0000-0000-0000000000ad', '10000000-0000-0000-0000-0000000000ad', 'L', 'a0');
insert into public.cards (id, list_id, title, position) values ('30000000-0000-0000-0000-0000000000ad', '20000000-0000-0000-0000-0000000000ad', 'C', 'a0');
insert into public.comments (card_id, body) values ('30000000-0000-0000-0000-0000000000ad', 'hi');

-- a regular non-member still sees nothing
select pg_temp.as_user('tester2@example.com');
do $$ begin
  if exists (select 1 from public.boards where id = '10000000-0000-0000-0000-0000000000ad') then raise exception 'FAIL: non-member sees board'; end if;
  raise notice 'OK: non-member blocked';
end $$;

select pg_temp.as_admin();
do $$ begin
  if not exists (select 1 from public.boards where id = '10000000-0000-0000-0000-0000000000ad') then raise exception 'FAIL: admin cannot see board'; end if;
  if (select count(*) from public.cards where board_id = '10000000-0000-0000-0000-0000000000ad') <> 1 then raise exception 'FAIL: admin cannot see cards'; end if;
  if (select count(*) from public.comments where board_id = '10000000-0000-0000-0000-0000000000ad') <> 1 then raise exception 'FAIL: admin cannot see comments'; end if;
  if (select count(*) from public.board_members where board_id = '10000000-0000-0000-0000-0000000000ad') <> 1 then raise exception 'FAIL: admin cannot see members'; end if;
  if exists (select 1 from public.board_share_links where board_id = '10000000-0000-0000-0000-0000000000ad') then raise exception 'FAIL: admin sees share links'; end if;
  raise notice 'OK: admin reads board content';
end $$;

-- writes stay blocked (RLS filters rows for update/delete, rejects inserts)
update public.cards set title = 'hacked' where id = '30000000-0000-0000-0000-0000000000ad';
delete from public.lists where id = '20000000-0000-0000-0000-0000000000ad';
update public.boards set title = 'hacked' where id = '10000000-0000-0000-0000-0000000000ad';
do $$ begin
  begin
    insert into public.cards (list_id, title, position) values ('20000000-0000-0000-0000-0000000000ad', 'x', 'b0');
    raise exception 'FAIL: admin inserted card';
  exception when insufficient_privilege then raise notice 'OK: admin insert rejected'; end;
  begin
    insert into public.comments (card_id, body) values ('30000000-0000-0000-0000-0000000000ad', 'x');
    raise exception 'FAIL: admin commented';
  exception when insufficient_privilege then raise notice 'OK: admin comment rejected'; end;
end $$;

reset role;
do $$ begin
  if (select title from public.cards where id = '30000000-0000-0000-0000-0000000000ad') <> 'C' then raise exception 'FAIL: admin updated card'; end if;
  if (select title from public.boards where id = '10000000-0000-0000-0000-0000000000ad') <> 'Peek test' then raise exception 'FAIL: admin updated board'; end if;
  if not exists (select 1 from public.lists where id = '20000000-0000-0000-0000-0000000000ad') then raise exception 'FAIL: admin deleted list'; end if;
  raise notice 'OK: admin update/delete had no effect';
end $$;

-- realtime: admin may read board topic but not write presence
select pg_temp.as_admin();
do $$ begin
  if not app_private.admin_can_read_topic('board:10000000-0000-0000-0000-0000000000ad') then raise exception 'FAIL: admin topic read'; end if;
  if app_private.can_access_topic('board:10000000-0000-0000-0000-0000000000ad') then raise exception 'FAIL: admin got member topic access'; end if;
  raise notice 'OK: realtime read-only for admin';
end $$;
select pg_temp.as_user('tester2@example.com');
do $$ begin
  if app_private.admin_can_read_topic('board:10000000-0000-0000-0000-0000000000ad') then raise exception 'FAIL: non-admin topic read'; end if;
  raise notice 'OK: realtime blocked for non-admin';
end $$;

rollback;
