-- Trello-style "mark complete" on the card itself (independent of the due date).
alter table public.cards add column completed boolean not null default false;

create or replace function app_private.cards_completed_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.completed is distinct from old.completed then
    perform app_private.log_activity(new.board_id, new.id,
      case when new.completed then 'card_completed' else 'card_uncompleted' end,
      jsonb_build_object('title', new.title));
  end if;
  return null;
end $$;

create trigger cards_completed_activity after update of completed on public.cards
  for each row execute function app_private.cards_completed_activity();
