-- Checklist items: several assignees per item + an optional due date.
--  * checklist_item_members (item_id, user_id) with board_id/card_id denormalized by trigger
--  * assignee must be a board member; removed automatically when they leave the board
--  * notify on assign ('item_assigned') and when an item is due within 24h ('item_due_soon')

alter table public.checklist_items add column due_date timestamptz;

create table public.checklist_item_members (
  item_id uuid not null references public.checklist_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade, -- denormalized (trigger)
  card_id uuid not null references public.cards(id) on delete cascade,   -- denormalized (trigger)
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
create index checklist_item_members_board_idx on public.checklist_item_members (board_id);
create index checklist_item_members_user_idx on public.checklist_item_members (user_id);
create index checklist_item_members_card_idx on public.checklist_item_members (card_id);

-- grants (self-hosted doesn't auto-grant): no UPDATE, rows are insert/delete only
grant select, insert, delete on public.checklist_item_members to authenticated;
grant all on public.checklist_item_members to service_role;

-- board/card come from the item; assignee must be on the board
create or replace function app_private.checklist_item_members_set()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_board uuid; v_card uuid;
begin
  select i.board_id, c.card_id into v_board, v_card
  from public.checklist_items i join public.checklists c on c.id = i.checklist_id
  where i.id = new.item_id;
  if v_board is null then
    raise exception 'checklist item % not found', new.item_id;
  end if;
  if not exists (select 1 from public.board_members where board_id = v_board and user_id = new.user_id) then
    raise exception 'user is not a member of this board';
  end if;
  new.board_id := v_board;
  new.card_id := v_card;
  return new;
end $$;

create trigger checklist_item_members_set before insert on public.checklist_item_members
  for each row execute function app_private.checklist_item_members_set();

-- RLS: same as other board-scoped tables (+ admin read-only peek)
alter table public.checklist_item_members enable row level security;
create policy checklist_item_members_member_all on public.checklist_item_members for all to authenticated
  using (app_private.is_board_member(board_id))
  with check (app_private.is_board_member(board_id));
create policy checklist_item_members_admin_select on public.checklist_item_members for select to authenticated
  using (app_private.is_admin());

-- realtime
create trigger checklist_item_members_broadcast after insert or update or delete on public.checklist_item_members
  for each row execute function app_private.broadcast_board_change();

-- leaving a board drops item assignments too
create or replace function app_private.on_board_member_removed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.card_members           where board_id = old.board_id and user_id = old.user_id;
  delete from public.checklist_item_members where board_id = old.board_id and user_id = old.user_id;
  delete from public.board_stars            where board_id = old.board_id and user_id = old.user_id;
  return old;
end $$;

-- notify on assign
create or replace function app_private.checklist_item_members_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.notify(new.user_id, 'item_assigned',
    jsonb_build_object('board_id', new.board_id, 'card_id', new.card_id, 'item_id', new.item_id,
                       'card_title', (select title from public.cards where id = new.card_id),
                       'item_text', left((select text from public.checklist_items where id = new.item_id), 140)));
  return null;
end $$;

create trigger checklist_item_members_notify after insert on public.checklist_item_members
  for each row execute function app_private.checklist_item_members_notify();

-- due soon for items: notify assignees once per item+due_date (unassigned items: nobody)
create or replace function app_private.notify_item_due_soon()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in
    select i.id as item_id, i.text, i.due_date, m.user_id as uid, m.board_id, m.card_id, c.title as card_title
    from public.checklist_items i
    join public.checklist_item_members m on m.item_id = i.id
    join public.cards c on c.id = m.card_id
    where i.due_date between now() and now() + interval '24 hours'
      and not i.completed
      and c.archived_at is null
      and not exists (
        select 1 from public.notifications n
        where n.user_id = m.user_id and n.type = 'item_due_soon'
          and n.payload->>'item_id' = i.id::text
          and n.payload->>'due_date' = to_jsonb(i.due_date)->>0
      )
  loop
    insert into public.notifications (user_id, type, payload)
    values (r.uid, 'item_due_soon', jsonb_build_object(
      'board_id', r.board_id, 'card_id', r.card_id, 'item_id', r.item_id,
      'card_title', r.card_title, 'item_text', left(r.text, 140), 'due_date', r.due_date));
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function app_private.notify_item_due_soon() from public, anon, authenticated;
revoke all on function app_private.checklist_item_members_set() from public, anon;
revoke all on function app_private.checklist_item_members_notify() from public, anon;

select cron.schedule('kangbang-item-due-soon', '*/15 * * * *', $$select app_private.notify_item_due_soon()$$);
