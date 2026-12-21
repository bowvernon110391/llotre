-- @mentions in comments.
-- Markup stored in comments.body: @[Display Name](<user uuid>)
-- Mentioned board members get a 'mentioned' notification (on insert, and on edit for newly added mentions).

create or replace function app_private.mention_ids(p_body text)
returns uuid[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct m[1]::uuid), '{}')
  from regexp_matches(
    p_body,
    '@\[[^\]]*\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)',
    'g'
  ) as m;
$$;

-- Body with mention markup collapsed to "@Name" (for excerpts).
create or replace function app_private.plain_body(p_body text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(
    p_body,
    '@\[([^\]]*)\]\([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)',
    '@\1',
    'g'
  );
$$;

create or replace function app_private.notify_mentions(p_comment public.comments, p_users uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_author text;
begin
  select coalesce(full_name, email) into v_author from public.profiles where id = p_comment.author_id;
  foreach v_uid in array p_users loop
    if exists (select 1 from public.board_members bm where bm.board_id = p_comment.board_id and bm.user_id = v_uid) then
      perform app_private.notify(v_uid, 'mentioned', jsonb_build_object(
        'board_id', p_comment.board_id,
        'card_id', p_comment.card_id,
        'comment_id', p_comment.id,
        'card_title', (select title from public.cards where id = p_comment.card_id),
        'author_name', v_author,
        'excerpt', left(app_private.plain_body(p_comment.body), 140)));
    end if;
  end loop;
end $$;

-- Replace comment notifications: mentioned users get 'mentioned'; other watchers
-- (assignees + creator) get 'comment_added' as before.
create or replace function app_private.comments_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_mentioned uuid[] := app_private.mention_ids(new.body);
begin
  perform app_private.notify_mentions(new, v_mentioned);

  for r in
    select distinct uid from (
      select cm.user_id as uid from public.card_members cm where cm.card_id = new.card_id
      union
      select c.created_by from public.cards c where c.id = new.card_id
    ) s
    where uid is not null
      and not (uid = any(v_mentioned))
      and exists (select 1 from public.board_members bm where bm.board_id = new.board_id and bm.user_id = s.uid)
  loop
    perform app_private.notify(r.uid, 'comment_added',
      jsonb_build_object('board_id', new.board_id, 'card_id', new.card_id, 'comment_id', new.id,
                         'card_title', (select title from public.cards where id = new.card_id),
                         'excerpt', left(app_private.plain_body(new.body), 140)));
  end loop;
  return null;
end $$;

-- Editing a comment: notify only users who weren't mentioned before.
create or replace function app_private.comments_mention_edit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old uuid[] := app_private.mention_ids(old.body);
  v_new uuid[] := app_private.mention_ids(new.body);
begin
  perform app_private.notify_mentions(
    new,
    coalesce((select array_agg(u) from unnest(v_new) u where not (u = any(v_old))), '{}')
  );
  return null;
end $$;

create trigger comments_mention_edit after update of body on public.comments
  for each row when (old.body is distinct from new.body)
  execute function app_private.comments_mention_edit();

-- Activity excerpts without markup.
create or replace function app_private.comments_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.log_activity(new.board_id, new.card_id, 'comment_added',
    jsonb_build_object('comment_id', new.id, 'excerpt', left(app_private.plain_body(new.body), 140)));
  return null;
end $$;
