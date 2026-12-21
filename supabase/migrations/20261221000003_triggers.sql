-- Triggers: signup/profile, admin bootstrap, invites, denormalized board_id,
-- updated_at, activity log, notifications, attachment file cleanup, JWT hook.

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------
create or replace function app_private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger boards_updated_at   before update on public.boards   for each row execute function app_private.set_updated_at();
create trigger lists_updated_at    before update on public.lists    for each row execute function app_private.set_updated_at();
create trigger cards_updated_at    before update on public.cards    for each row execute function app_private.set_updated_at();
create trigger comments_updated_at before update on public.comments for each row execute function app_private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Signup: auth.users -> profiles. Admin = email in app_private.settings('admin_email').
-- ---------------------------------------------------------------------------
create or replace function app_private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(coalesce(new.email, ''));
  v_admin text;
  v_is_admin boolean;
begin
  select lower(value) into v_admin from app_private.settings where key = 'admin_email';
  v_is_admin := v_admin is not null and v_admin <> '' and v_email = v_admin;

  insert into public.profiles (id, email, full_name, avatar_url, role, status, reviewed_at)
  values (
    new.id,
    v_email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture'),
    case when v_is_admin then 'admin' else 'member' end,
    case when v_is_admin then 'approved' else 'pending' end,
    case when v_is_admin then now() end
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app_private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Invites: accepted when the invitee is (or becomes) approved.
-- ---------------------------------------------------------------------------
create or replace function app_private.accept_invites_for(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.board_members (board_id, user_id, role)
  select i.board_id, p_user, i.role
  from public.board_invites i
  where i.email = p_email and i.accepted_at is null
  on conflict do nothing;

  update public.board_invites
  set accepted_at = now()
  where email = p_email and accepted_at is null;
end $$;

create or replace function app_private.on_profile_approved()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    perform app_private.accept_invites_for(new.id, new.email);
  end if;
  return new;
end $$;

create trigger profiles_approved
  after insert or update of status on public.profiles
  for each row execute function app_private.on_profile_approved();

create or replace function app_private.on_invite_created()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select id into v_user from public.profiles where email = new.email and status = 'approved';
  if v_user is not null then
    perform app_private.accept_invites_for(v_user, new.email);
  end if;
  return new;
end $$;

create trigger board_invites_created
  after insert on public.board_invites
  for each row execute function app_private.on_invite_created();

-- normalize invite email
create or replace function app_private.lower_email()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  return new;
end $$;

create trigger board_invites_lower_email
  before insert on public.board_invites
  for each row execute function app_private.lower_email();

-- ---------------------------------------------------------------------------
-- Board owner membership
-- ---------------------------------------------------------------------------
create or replace function app_private.on_board_created()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.board_members (board_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (board_id, user_id) do update set role = 'owner';
  return new;
end $$;

create trigger boards_created
  after insert on public.boards
  for each row execute function app_private.on_board_created();

-- ---------------------------------------------------------------------------
-- Denormalized board_id (BEFORE triggers run before RLS WITH CHECK and NOT NULL).
-- Cross-board moves are rejected in v1.
-- ---------------------------------------------------------------------------
create or replace function app_private.lists_lock_board()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.board_id <> old.board_id then
    raise exception 'moving a list to another board is not supported';
  end if;
  return new;
end $$;

create trigger lists_lock_board before update of board_id on public.lists
  for each row execute function app_private.lists_lock_board();

create or replace function app_private.cards_set_board()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_board uuid;
begin
  select board_id into v_board from public.lists where id = new.list_id;
  if v_board is null then
    raise exception 'list % not found', new.list_id;
  end if;
  if tg_op = 'UPDATE' and v_board <> old.board_id then
    raise exception 'moving a card to another board is not supported';
  end if;
  new.board_id := v_board;
  return new;
end $$;

create trigger cards_set_board before insert or update of list_id, board_id on public.cards
  for each row execute function app_private.cards_set_board();

-- generic: child of cards (card_id -> board_id)
create or replace function app_private.card_child_set_board()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_board uuid;
begin
  select board_id into v_board from public.cards where id = new.card_id;
  if v_board is null then
    raise exception 'card % not found', new.card_id;
  end if;
  if tg_op = 'UPDATE' and v_board <> old.board_id then
    raise exception 'moving to another board is not supported';
  end if;
  new.board_id := v_board;
  return new;
end $$;

create trigger card_labels_set_board  before insert or update on public.card_labels  for each row execute function app_private.card_child_set_board();
create trigger card_members_set_board before insert or update on public.card_members for each row execute function app_private.card_child_set_board();
create trigger checklists_set_board   before insert or update of card_id, board_id on public.checklists for each row execute function app_private.card_child_set_board();
create trigger comments_set_board     before insert or update of card_id, board_id on public.comments   for each row execute function app_private.card_child_set_board();
create trigger attachments_set_board  before insert or update of card_id, board_id on public.attachments for each row execute function app_private.card_child_set_board();

create or replace function app_private.checklist_items_set_board()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_board uuid;
begin
  select board_id into v_board from public.checklists where id = new.checklist_id;
  if v_board is null then
    raise exception 'checklist % not found', new.checklist_id;
  end if;
  if tg_op = 'UPDATE' and v_board <> old.board_id then
    raise exception 'moving to another board is not supported';
  end if;
  new.board_id := v_board;
  return new;
end $$;

create trigger checklist_items_set_board before insert or update of checklist_id, board_id on public.checklist_items
  for each row execute function app_private.checklist_items_set_board();

-- integrity: label must belong to the card's board; assignee must be a board member
create or replace function app_private.card_labels_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.labels where id = new.label_id and board_id = new.board_id) then
    raise exception 'label does not belong to this board';
  end if;
  return new;
end $$;

-- BEFORE triggers fire in name order: "z_check" runs after "set_board".
create trigger card_labels_z_check before insert or update on public.card_labels
  for each row execute function app_private.card_labels_check();

create or replace function app_private.card_members_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.board_members where board_id = new.board_id and user_id = new.user_id) then
    raise exception 'user is not a member of this board';
  end if;
  return new;
end $$;

create trigger card_members_z_check before insert or update on public.card_members
  for each row execute function app_private.card_members_check();

-- When someone leaves/is removed from a board, drop their card assignments there.
create or replace function app_private.on_board_member_removed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.card_members where board_id = old.board_id and user_id = old.user_id;
  delete from public.board_stars  where board_id = old.board_id and user_id = old.user_id;
  return old;
end $$;

create trigger board_members_removed after delete on public.board_members
  for each row execute function app_private.on_board_member_removed();

-- cover attachment must belong to the same card
create or replace function app_private.cards_check_cover()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.cover_attachment_id is not null and not exists (
    select 1 from public.attachments where id = new.cover_attachment_id and card_id = new.id
  ) then
    raise exception 'cover attachment must belong to this card';
  end if;
  return new;
end $$;

create trigger cards_z_check_cover before insert or update of cover_attachment_id on public.cards
  for each row execute function app_private.cards_check_cover();

-- ---------------------------------------------------------------------------
-- Attachment file cleanup queue
-- ---------------------------------------------------------------------------
create or replace function app_private.on_attachment_deleted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app_private.deleted_files (stored_name) values (old.stored_name)
  on conflict do nothing;
  return old;
end $$;

create trigger attachments_deleted after delete on public.attachments
  for each row execute function app_private.on_attachment_deleted();

-- ---------------------------------------------------------------------------
-- Activity log
-- ---------------------------------------------------------------------------
create or replace function app_private.log_activity(
  p_board uuid, p_card uuid, p_type text, p_data jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activities (board_id, card_id, actor_id, type, data)
  values (p_board, p_card, (select auth.uid()), p_type, coalesce(p_data, '{}'::jsonb));
end $$;

create or replace function app_private.cards_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app_private.log_activity(new.board_id, new.id, 'card_created',
      jsonb_build_object('title', new.title, 'list_id', new.list_id));
  elsif tg_op = 'UPDATE' then
    if new.list_id <> old.list_id then
      perform app_private.log_activity(new.board_id, new.id, 'card_moved',
        jsonb_build_object('title', new.title, 'from_list', old.list_id, 'to_list', new.list_id));
    end if;
    if new.archived_at is not null and old.archived_at is null then
      perform app_private.log_activity(new.board_id, new.id, 'card_archived', jsonb_build_object('title', new.title));
    elsif new.archived_at is null and old.archived_at is not null then
      perform app_private.log_activity(new.board_id, new.id, 'card_restored', jsonb_build_object('title', new.title));
    end if;
    if new.title <> old.title then
      perform app_private.log_activity(new.board_id, new.id, 'card_renamed',
        jsonb_build_object('from', old.title, 'to', new.title));
    end if;
    if new.due_date is distinct from old.due_date then
      perform app_private.log_activity(new.board_id, new.id, 'card_due_changed',
        jsonb_build_object('title', new.title, 'due_date', new.due_date));
    end if;
    if new.due_complete and not old.due_complete then
      perform app_private.log_activity(new.board_id, new.id, 'card_due_completed', jsonb_build_object('title', new.title));
    end if;
  end if;
  return null;
end $$;

create trigger cards_activity after insert or update on public.cards
  for each row execute function app_private.cards_activity();

create or replace function app_private.lists_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app_private.log_activity(new.board_id, null, 'list_created', jsonb_build_object('title', new.title));
  elsif new.archived_at is not null and old.archived_at is null then
    perform app_private.log_activity(new.board_id, null, 'list_archived', jsonb_build_object('title', new.title));
  elsif new.archived_at is null and old.archived_at is not null then
    perform app_private.log_activity(new.board_id, null, 'list_restored', jsonb_build_object('title', new.title));
  end if;
  return null;
end $$;

create trigger lists_activity after insert or update on public.lists
  for each row execute function app_private.lists_activity();

create or replace function app_private.comments_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.log_activity(new.board_id, new.card_id, 'comment_added',
    jsonb_build_object('comment_id', new.id, 'excerpt', left(new.body, 140)));
  return null;
end $$;

create trigger comments_activity after insert on public.comments
  for each row execute function app_private.comments_activity();

create or replace function app_private.attachments_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.log_activity(new.board_id, new.card_id, 'attachment_added',
    jsonb_build_object('attachment_id', new.id, 'filename', new.filename));
  return null;
end $$;

create trigger attachments_activity after insert on public.attachments
  for each row execute function app_private.attachments_activity();

create or replace function app_private.board_members_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.role <> 'owner' then
      perform app_private.log_activity(new.board_id, null, 'member_added', jsonb_build_object('user_id', new.user_id));
    end if;
  else
    if exists (select 1 from public.boards where id = old.board_id) then
      perform app_private.log_activity(old.board_id, null, 'member_removed', jsonb_build_object('user_id', old.user_id));
    end if;
  end if;
  return null;
end $$;

create trigger board_members_activity after insert or delete on public.board_members
  for each row execute function app_private.board_members_activity();

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create or replace function app_private.notify(p_user uuid, p_type text, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user = (select auth.uid()) then
    return; -- never notify yourself
  end if;
  insert into public.notifications (user_id, type, payload) values (p_user, p_type, p_payload);
end $$;

create or replace function app_private.board_members_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role <> 'owner' then
    perform app_private.notify(new.user_id, 'board_added',
      jsonb_build_object('board_id', new.board_id,
                         'board_title', (select title from public.boards where id = new.board_id)));
  end if;
  return null;
end $$;

create trigger board_members_notify after insert on public.board_members
  for each row execute function app_private.board_members_notify();

create or replace function app_private.card_members_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.notify(new.user_id, 'card_assigned',
    jsonb_build_object('board_id', new.board_id, 'card_id', new.card_id,
                       'card_title', (select title from public.cards where id = new.card_id)));
  return null;
end $$;

create trigger card_members_notify after insert on public.card_members
  for each row execute function app_private.card_members_notify();

-- comment -> card assignees + card creator (deduped, minus the author)
create or replace function app_private.comments_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select distinct uid from (
      select cm.user_id as uid from public.card_members cm where cm.card_id = new.card_id
      union
      select c.created_by from public.cards c where c.id = new.card_id
    ) s
    where uid is not null
      and exists (select 1 from public.board_members bm where bm.board_id = new.board_id and bm.user_id = s.uid)
  loop
    perform app_private.notify(r.uid, 'comment_added',
      jsonb_build_object('board_id', new.board_id, 'card_id', new.card_id, 'comment_id', new.id,
                         'card_title', (select title from public.cards where id = new.card_id),
                         'excerpt', left(new.body, 140)));
  end loop;
  return null;
end $$;

create trigger comments_notify after insert on public.comments
  for each row execute function app_private.comments_notify();

-- ---------------------------------------------------------------------------
-- Custom Access Token hook: adds app_status / app_role claims to the JWT.
-- ---------------------------------------------------------------------------
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_claims jsonb := event->'claims';
  v_status text;
  v_role text;
begin
  select status, role into v_status, v_role
  from public.profiles where id = (event->>'user_id')::uuid;

  v_claims := jsonb_set(v_claims, '{app_status}', to_jsonb(coalesce(v_status, 'pending')));
  v_claims := jsonb_set(v_claims, '{app_role}',   to_jsonb(coalesce(v_role, 'member')));
  return jsonb_set(event, '{claims}', v_claims);
end $$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;
grant select on table public.profiles to supabase_auth_admin;
create policy profiles_auth_admin_read on public.profiles as permissive for select
  to supabase_auth_admin using (true);
