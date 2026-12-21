-- Due-soon notifications via pg_cron (every 15 min).
-- Notifies card assignees (or the creator when nobody is assigned) once per card+due_date.

create extension if not exists pg_cron;

create or replace function app_private.notify_due_soon()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select c.id as card_id, c.board_id, c.title, c.due_date, u.uid
    from public.cards c
    cross join lateral (
      select cm.user_id as uid from public.card_members cm where cm.card_id = c.id
      union
      select c.created_by where not exists (select 1 from public.card_members cm2 where cm2.card_id = c.id)
    ) u
    where c.due_date between now() and now() + interval '24 hours'
      and not c.due_complete
      and c.archived_at is null
      and u.uid is not null
      and exists (select 1 from public.board_members bm where bm.board_id = c.board_id and bm.user_id = u.uid)
      and not exists (
        select 1 from public.notifications n
        where n.user_id = u.uid and n.type = 'due_soon'
          and n.payload->>'card_id' = c.id::text
          and n.payload->>'due_date' = to_jsonb(c.due_date)->>0
      )
  loop
    insert into public.notifications (user_id, type, payload)
    values (r.uid, 'due_soon', jsonb_build_object(
      'board_id', r.board_id, 'card_id', r.card_id, 'card_title', r.title, 'due_date', r.due_date));
    n := n + 1;
  end loop;
  return n;
end $$;

select cron.schedule('kangbang-due-soon', '*/15 * * * *', $$select app_private.notify_due_soon()$$);
