-- Hardening rules (rolled back). Uses the local test users.
-- Run: docker exec -i supabase_db_KanGbang psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/hardening.sql
begin;

create or replace function pg_temp.as_user(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles p where p.email = $1), 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- profile sanitize on signup: non-https avatar dropped, signup still succeeds
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'evil@example.com', '{"full_name":"  Evil  ","avatar_url":"javascript:alert(1)"}', 'authenticated', 'authenticated');
do $$ begin
  if (select avatar_url from public.profiles where email = 'evil@example.com') is not null then raise exception 'FAIL: bad avatar kept'; end if;
  if (select full_name from public.profiles where email = 'evil@example.com') <> 'Evil' then raise exception 'FAIL: name not trimmed'; end if;
  raise notice 'OK: profile sanitized';
end $$;

select pg_temp.as_user('tester@example.com');
insert into public.boards (id, title) values ('10000000-0000-0000-0000-0000000000bb', 'Hardening test');
insert into public.lists (id, board_id, title, position) values ('20000000-0000-0000-0000-0000000000bb', '10000000-0000-0000-0000-0000000000bb', 'L', 'a0');

-- created_by can't be spoofed on insert or changed on update
insert into public.cards (id, list_id, title, position, created_by)
  values ('30000000-0000-0000-0000-0000000000bb', '20000000-0000-0000-0000-0000000000bb', 'C', 'a0',
          (select id from public.profiles where email = 'tester2@example.com'));
update public.cards set created_by = (select id from public.profiles where email = 'tester2@example.com') where id = '30000000-0000-0000-0000-0000000000bb';
do $$ begin
  if (select created_by from public.cards where id = '30000000-0000-0000-0000-0000000000bb') <> auth.uid() then raise exception 'FAIL: created_by spoofed'; end if;
  raise notice 'OK: created_by locked';
end $$;

-- invited_by can't be spoofed
insert into public.board_invites (board_id, email, invited_by)
  values ('10000000-0000-0000-0000-0000000000bb', 'nobody@example.com', (select id from public.profiles where email = 'tester2@example.com'));
do $$ begin
  if (select invited_by from public.board_invites where email = 'nobody@example.com') <> auth.uid() then raise exception 'FAIL: invited_by spoofed'; end if;
  raise notice 'OK: invited_by locked';
end $$;

-- format checks
do $$ begin
  begin update public.cards set cover_color = 'red;background:url(x)' where id = '30000000-0000-0000-0000-0000000000bb';
    raise exception 'FAIL: bad cover_color accepted';
  exception when check_violation then raise notice 'OK: cover_color checked'; end;
  begin update public.boards set background = 'url(x)' where id = '10000000-0000-0000-0000-0000000000bb';
    raise exception 'FAIL: bad background accepted';
  exception when check_violation then raise notice 'OK: background checked'; end;
  begin insert into public.labels (board_id, color) values ('10000000-0000-0000-0000-0000000000bb', 'blue');
    raise exception 'FAIL: bad label color accepted';
  exception when check_violation then raise notice 'OK: label color checked'; end;
end $$;

-- clients can't insert attachment rows
do $$ begin
  begin insert into public.attachments (card_id, filename, stored_name, mime, size_bytes)
      values ('30000000-0000-0000-0000-0000000000bb', 'x', '00000000-0000-0000-0000-000000000000', 'text/plain', 1);
    raise exception 'FAIL: client attachment insert allowed';
  exception when insufficient_privilege then raise notice 'OK: attachment insert denied'; end;
end $$;

rollback;
