-- Hardening: size/format limits, anti-spoofing of authorship columns,
-- attachment rows only created server-side (service role) by POST /api/attachments.

-- ---------------------------------------------------------------------------
-- Length / format checks
-- ---------------------------------------------------------------------------
alter table public.boards
  add constraint boards_background_fmt check (background ~ '^[a-z0-9-]{1,32}$');

alter table public.board_invites
  add constraint board_invites_email_len check (length(email) between 3 and 320);

alter table public.cards
  add constraint cards_description_len check (description is null or length(description) <= 20000),
  add constraint cards_cover_color_fmt check (cover_color is null or cover_color ~ '^#[0-9a-fA-F]{6}$');

alter table public.labels
  add constraint labels_name_len check (name is null or length(name) <= 100),
  add constraint labels_color_fmt check (color ~ '^#[0-9a-fA-F]{6}$');

alter table public.checklists
  add constraint checklists_title_len check (length(title) between 1 and 200);

alter table public.attachments
  add constraint attachments_filename_len check (length(filename) between 1 and 255),
  add constraint attachments_mime_len check (length(mime) between 1 and 255),
  add constraint attachments_stored_name_fmt check (stored_name ~ '^[0-9a-f-]{36}(\.[a-z0-9]{1,10})?$');

-- ---------------------------------------------------------------------------
-- Profiles: sanitize instead of reject, so OAuth signup never fails on odd metadata.
-- ---------------------------------------------------------------------------
create or replace function app_private.profiles_sanitize()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.full_name := nullif(left(btrim(new.full_name), 200), '');
  if new.avatar_url is not null and (new.avatar_url !~ '^https://' or length(new.avatar_url) > 2048) then
    new.avatar_url := null;
  end if;
  return new;
end $$;

create trigger profiles_sanitize before insert or update of full_name, avatar_url on public.profiles
  for each row execute function app_private.profiles_sanitize();

-- ---------------------------------------------------------------------------
-- Anti-spoofing: client (role "authenticated") can't choose/alter authorship.
-- SECURITY DEFINER functions (share-link join etc.) run as the owner and keep their values.
-- ---------------------------------------------------------------------------
create or replace function app_private.cards_lock_created_by()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
    else
      new.created_by := old.created_by;
    end if;
  end if;
  return new;
end $$;

create trigger cards_lock_created_by before insert or update of created_by on public.cards
  for each row execute function app_private.cards_lock_created_by();

create or replace function app_private.invites_lock_invited_by()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    new.invited_by := auth.uid();
  end if;
  return new;
end $$;

create trigger invites_lock_invited_by before insert on public.board_invites
  for each row execute function app_private.invites_lock_invited_by();

-- ---------------------------------------------------------------------------
-- Attachments: metadata rows are inserted by the upload route with the service role
-- (after it wrote the file). Clients can't create rows pointing at arbitrary files.
-- ---------------------------------------------------------------------------
revoke insert on public.attachments from authenticated;
drop policy if exists attachments_insert on public.attachments;

-- Service-role inserts have no auth.uid(): take the actor from uploader_id.
create or replace function app_private.attachments_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activities (board_id, card_id, actor_id, type, data)
  values (new.board_id, new.card_id, new.uploader_id, 'attachment_added',
    jsonb_build_object('attachment_id', new.id, 'filename', new.filename));
  return null;
end $$;
