-- Smoke test for triggers + RLS. Everything runs in a transaction and is rolled back.
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/smoke.sql
begin;

-- users: admin (matches seed admin_email), bob (pending), carol (approved later)
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values
  ('00000000-0000-0000-0000-00000000000a', 'BowVernon110391@gmail.com', '{"full_name":"Admin","picture":"http://x/a.png"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com',   '{"name":"Bob"}',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.com', '{"name":"Carol"}', 'authenticated', 'authenticated');

select email, role, status, avatar_url from public.profiles order by email;

-- hook output
select public.custom_access_token_hook(jsonb_build_object(
  'user_id', '00000000-0000-0000-0000-00000000000a', 'claims', '{"sub":"x"}'::jsonb))->'claims' as admin_claims;

create or replace function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- pending bob cannot create a board
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  begin
    insert into public.boards (title) values ('bob board');
    raise exception 'FAIL: pending user created a board';
  exception when insufficient_privilege then raise notice 'OK: pending user blocked';
  end;
end $$;
reset role;

-- admin creates a board, list, cards; invites bob (pending) and carol
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.boards (id, title) values ('10000000-0000-0000-0000-000000000001', 'Admin board') returning id, owner_id;
insert into public.lists (id, board_id, title, position) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Todo', 'a0'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Done', 'a1');
insert into public.cards (id, list_id, title, position) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Card 1', 'a0')
  returning board_id;
update public.cards set list_id = '20000000-0000-0000-0000-000000000002' where id = '30000000-0000-0000-0000-000000000001';
insert into public.board_invites (board_id, email) values
  ('10000000-0000-0000-0000-000000000001', ' Bob@Example.com '),
  ('10000000-0000-0000-0000-000000000001', 'carol@example.com');
-- admin cannot approve via the API (column grants)
do $$ begin
  begin
    update public.profiles set status = 'approved' where email = 'bob@example.com';
    raise exception 'FAIL: status updatable by authenticated';
  exception when insufficient_privilege then raise notice 'OK: status not updatable via API';
  end;
end $$;
reset role;

-- approval happens via service role (here: postgres)
update public.profiles set status = 'approved', reviewed_at = now() where email = 'bob@example.com';
select email, accepted_at is not null as accepted from public.board_invites order by email;

-- bob sees the board now; carol (pending) does not
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select count(*) as bob_boards from public.boards;
insert into public.card_members (card_id, user_id) values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
insert into public.comments (card_id, body) values ('30000000-0000-0000-0000-000000000001', 'hello from bob');
-- bob cannot delete the board
delete from public.boards where id = '10000000-0000-0000-0000-000000000001';
reset role;
select count(*) as boards_after_bob_delete from public.boards;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select count(*) as carol_boards, (select count(*) from public.profiles) as carol_sees_profiles from public.boards;
reset role;

-- cross-board move rejected
insert into public.boards (id, title, owner_id) values ('10000000-0000-0000-0000-000000000002', 'Other', '00000000-0000-0000-0000-00000000000a');
insert into public.lists (id, board_id, title, position) values ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002', 'X', 'a0');
do $$ begin
  begin
    update public.cards set list_id = '20000000-0000-0000-0000-000000000009' where id = '30000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: cross-board move allowed';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'OK: cross-board move rejected (%)', sqlerrm;
  end;
end $$;

select type, data->>'title' as title from public.activities where board_id = '10000000-0000-0000-0000-000000000001' order by created_at, type;
select p.email, n.type from public.notifications n join public.profiles p on p.id = n.user_id order by 1, 2;

-- realtime topic auth
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select app_private.can_access_topic('board:10000000-0000-0000-0000-000000000001') as bob_board1,
       app_private.can_access_topic('board:10000000-0000-0000-0000-000000000002') as bob_board2,
       app_private.can_access_topic('board:garbage') as garbage,
       app_private.can_access_topic('user:00000000-0000-0000-0000-00000000000b') as own_user,
       app_private.can_access_topic('user:00000000-0000-0000-0000-00000000000a') as other_user;
reset role;

rollback;
