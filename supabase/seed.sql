-- Local dev seed (runs after migrations on `supabase start` / `supabase db reset`).
-- Prod: run the same insert manually with the prod admin email.
insert into app_private.settings (key, value)
values ('admin_email', 'bowvernon110391@gmail.com')
on conflict (key) do update set value = excluded.value;
