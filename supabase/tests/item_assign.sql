-- Checklist item assignees + due (rolled back). Uses tester / tester2 (tester2 not on the new board at first).
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/item_assign.sql
begin;

create or replace function pg_temp.as_user(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.email = $1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

select pg_temp.as_user('tester@example.com');
insert into public.boards (id, title) values ('10000000-0000-0000-0000-0000000000a5', 'Item assign');
insert into public.lists (id, board_id, title, position) values ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-0000000000a5', 'L', 'a0');
insert into public.cards (id, list_id, title, position) values ('30000000-0000-0000-0000-0000000000a5', '20000000-0000-0000-0000-0000000000a5', 'C', 'a0');
insert into public.checklists (id, card_id, title, position) values ('40000000-0000-0000-0000-0000000000a5', '30000000-0000-0000-0000-0000000000a5', 'CL', 'a0');
insert into public.checklist_items (id, checklist_id, text, position, due_date)
  values ('50000000-0000-0000-0000-0000000000a5', '40000000-0000-0000-0000-0000000000a5', '**do** it', 'a0', now() + interval '2 hours');

-- non-member can't be assigned
do $$ begin
  begin
    insert into public.checklist_item_members (item_id, user_id)
      values ('50000000-0000-0000-0000-0000000000a5', (select id from public.profiles where email = 'tester2@example.com'));
    raise exception 'FAIL: non-member assigned';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'OK: non-member rejected';
  end;
end $$;

reset role;
insert into public.board_members (board_id, user_id, role)
  values ('10000000-0000-0000-0000-0000000000a5', (select id from public.profiles where email = 'tester2@example.com'), 'editor');
select pg_temp.as_user('tester@example.com');

insert into public.checklist_item_members (item_id, user_id, board_id, card_id)
  values ('50000000-0000-0000-0000-0000000000a5', (select id from public.profiles where email = 'tester2@example.com'),
          '10000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-0000000000a5'); -- bogus card_id gets overwritten
insert into public.checklist_item_members (item_id, user_id)
  values ('50000000-0000-0000-0000-0000000000a5', (select id from public.profiles where email = 'tester@example.com'));

reset role;
do $$ begin
  if (select card_id from public.checklist_item_members where user_id = (select id from public.profiles where email = 'tester2@example.com')
      and item_id = '50000000-0000-0000-0000-0000000000a5') <> '30000000-0000-0000-0000-0000000000a5' then
    raise exception 'FAIL: card_id not derived';
  end if;
  if (select count(*) from public.checklist_item_members where item_id = '50000000-0000-0000-0000-0000000000a5') <> 2 then raise exception 'FAIL: multi assign'; end if;
  if not exists (select 1 from public.notifications where type = 'item_assigned' and payload->>'item_id' = '50000000-0000-0000-0000-0000000000a5'
      and user_id = (select id from public.profiles where email = 'tester2@example.com')) then raise exception 'FAIL: no assign notification'; end if;
  if exists (select 1 from public.notifications where type = 'item_assigned' and payload->>'item_id' = '50000000-0000-0000-0000-0000000000a5'
      and user_id = (select id from public.profiles where email = 'tester@example.com')) then raise exception 'FAIL: self-notified'; end if;
  raise notice 'OK: assign + notify';
end $$;

-- due soon: both assignees notified once (cron fn is idempotent)
do $$ begin
  perform app_private.notify_item_due_soon();
  perform app_private.notify_item_due_soon();
  if (select count(*) from public.notifications where type = 'item_due_soon' and payload->>'item_id' = '50000000-0000-0000-0000-0000000000a5') <> 2 then
    raise exception 'FAIL: item due soon count';
  end if;
  raise notice 'OK: item due soon';
end $$;

-- other non-member can't read
select pg_temp.as_user('tester2@example.com');
do $$ begin
  if (select count(*) from public.checklist_item_members where item_id = '50000000-0000-0000-0000-0000000000a5') <> 2 then raise exception 'FAIL: member cannot read'; end if;
  raise notice 'OK: member reads';
end $$;

-- leaving the board clears their item assignments
delete from public.board_members where board_id = '10000000-0000-0000-0000-0000000000a5' and user_id = auth.uid();
reset role;
do $$ begin
  if exists (select 1 from public.checklist_item_members where user_id = (select id from public.profiles where email = 'tester2@example.com')
      and board_id = '10000000-0000-0000-0000-0000000000a5') then raise exception 'FAIL: assignment kept after leave'; end if;
  raise notice 'OK: cleared on leave';
end $$;

-- deleting the item cascades
delete from public.checklist_items where id = '50000000-0000-0000-0000-0000000000a5';
do $$ begin
  if exists (select 1 from public.checklist_item_members where item_id = '50000000-0000-0000-0000-0000000000a5') then raise exception 'FAIL: cascade'; end if;
  raise notice 'OK: cascade on item delete';
end $$;

rollback;
