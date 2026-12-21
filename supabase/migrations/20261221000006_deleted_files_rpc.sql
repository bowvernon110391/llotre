-- Service-role-only RPCs for the attachment file cleanup queue (app_private isn't exposed via PostgREST).

create or replace function public.deleted_files_list(max_rows integer default 200)
returns setof text language sql security definer set search_path = '' as $$
  select stored_name from app_private.deleted_files order by deleted_at limit max_rows;
$$;

create or replace function public.deleted_files_ack(names text[])
returns void language sql security definer set search_path = '' as $$
  delete from app_private.deleted_files where stored_name = any(names);
$$;

revoke all on function public.deleted_files_list(integer) from public, anon, authenticated;
revoke all on function public.deleted_files_ack(text[]) from public, anon, authenticated;
grant execute on function public.deleted_files_list(integer) to service_role;
grant execute on function public.deleted_files_ack(text[]) to service_role;
