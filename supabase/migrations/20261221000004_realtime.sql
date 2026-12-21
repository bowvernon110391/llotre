-- Realtime: DB triggers broadcast row changes to private channels.
--   board:{board_id}  -> lists, cards, labels, card_labels, card_members, checklists,
--                        checklist_items, comments, attachments, activities, board_members, boards
--   user:{user_id}    -> notifications
-- Payload (realtime.broadcast_changes): { operation, table, schema, record, old_record }.

create or replace function app_private.broadcast_board_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_board uuid;
begin
  if tg_table_name = 'boards' then
    v_board := coalesce(new.id, old.id);
  else
    v_board := coalesce(new.board_id, old.board_id);
  end if;

  perform realtime.broadcast_changes(
    'board:' || v_board::text,  -- topic
    tg_op,                      -- event
    tg_op,                      -- operation
    tg_table_name,
    tg_table_schema,
    new,
    old
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'boards','board_members','lists','cards','labels','card_labels','card_members',
    'checklists','checklist_items','comments','attachments','activities'
  ]
  loop
    execute format(
      'create trigger %1$s_broadcast after insert or update or delete on public.%1$I
         for each row execute function app_private.broadcast_board_change()', t);
  end loop;
end $$;

create or replace function app_private.broadcast_user_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.broadcast_changes(
    'user:' || coalesce(new.user_id, old.user_id)::text,
    tg_op, tg_op, tg_table_name, tg_table_schema, new, old
  );
  return null;
end $$;

create trigger notifications_broadcast after insert or update or delete on public.notifications
  for each row execute function app_private.broadcast_user_notification();

-- ---------------------------------------------------------------------------
-- Channel authorization (Realtime Authorization reads realtime.messages RLS).
-- ---------------------------------------------------------------------------
create or replace function app_private.can_access_topic(p_topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_topic like 'board:%' then
    begin
      v_id := substr(p_topic, 7)::uuid;
    exception when others then
      return false;
    end;
    return app_private.is_board_member(v_id);
  elsif p_topic like 'user:%' then
    return p_topic = 'user:' || (select auth.uid())::text and app_private.is_approved();
  end if;
  return false;
end $$;

grant execute on function app_private.can_access_topic(text) to authenticated;

-- receive broadcasts + presence on authorized topics
create policy kangbang_realtime_read on realtime.messages for select to authenticated
  using (app_private.can_access_topic((select realtime.topic())));

-- clients may only *send* presence (not forge broadcast row changes)
create policy kangbang_realtime_presence_write on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension = 'presence'
    and app_private.can_access_topic((select realtime.topic()))
  );
