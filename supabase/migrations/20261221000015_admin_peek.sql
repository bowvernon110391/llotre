-- Admin read-only "peek" into every board.
-- Extra permissive SELECT policies only: admins can read board content and receive
-- realtime row broadcasts, but cannot write anything (insert/update/delete policies
-- stay member-only) and cannot send presence on boards they don't belong to.
-- Invites, share links and stars stay member-only.

do $$
declare t text;
begin
  foreach t in array array[
    'boards','board_members','lists','cards','labels','card_labels','card_members',
    'checklists','checklist_items','comments','attachments','activities'
  ]
  loop
    execute format('drop policy if exists %1$s_admin_select on public.%1$I', t);
    execute format(
      'create policy %1$s_admin_select on public.%1$I for select to authenticated
         using (app_private.is_admin())', t);
  end loop;
end $$;

-- Realtime: admins may receive (not send) on any board topic.
create or replace function app_private.admin_can_read_topic(p_topic text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_topic like 'board:%' and app_private.is_admin();
$$;

revoke all on function app_private.admin_can_read_topic(text) from public, anon;
grant execute on function app_private.admin_can_read_topic(text) to authenticated, service_role;

drop policy if exists kangbang_realtime_admin_read on realtime.messages;
create policy kangbang_realtime_admin_read on realtime.messages for select to authenticated
  using (app_private.admin_can_read_topic((select realtime.topic())));
