# Llotre production deploy (`proyek.bullsh.id` on `bullshid`)

Layout on the VPS (user `glowie`):

```
~/apps/llotre/
  app/              # this repo (git archive from the dev PC)
  supabase-docker/  # official supabase/supabase `docker/` dir, pinned commit
    .env            # secrets (never committed)
    volumes/attachments/   # uploaded files (uid 1000)
  backups/
```

Ports (all 127.0.0.1): web 21220, Supabase API gateway 21221, Postgres 21222.
The host Caddy (`/etc/caddy/Caddyfile`) is the only public entry point.

Compose command used everywhere below:

```sh
cd ~/apps/llotre/supabase-docker
alias dc='docker compose -f docker-compose.yml -f ../app/deploy/docker-compose.override.yml'
```

## 1. First install

1. **Code**, from the dev PC (repo root):
   `git archive HEAD | ssh bullshid 'mkdir -p ~/apps/llotre/app && tar -x -C ~/apps/llotre/app'`
2. **Supabase docker dir** (on the VPS):
   ```sh
   cd ~/apps/llotre && git clone --depth 1 --filter=blob:none --sparse https://github.com/supabase/supabase sb-src
   cd sb-src && git sparse-checkout set docker && git checkout d40100c8fb453ae4b79436ce0298a86da6c912e5
   # ^ commit the override was validated against (`docker compose config`, 2026-12-21)
   cp -r docker ../supabase-docker && cd .. && rm -rf sb-src
   cd supabase-docker && cp .env.example .env
   ```
3. **Secrets**: generate with the dir's own helper (`sh utils/generate-keys.sh` or what its README says
   at that commit), then append `../app/deploy/env.llotre.example` and fill in the Google values.
   Check `POSTGRES_PASSWORD`, `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY`, `DASHBOARD_PASSWORD` are not the defaults.
4. `mkdir -p volumes/attachments && dc up -d --build` and wait for `dc ps` to show everything healthy.
5. **Migrations** from the dev PC over an SSH tunnel:
   ```sh
   ssh -N -L 54399:127.0.0.1:21222 bullshid &
   web/node_modules/.bin/supabase db push --db-url "postgresql://postgres:<POSTGRES_PASSWORD>@127.0.0.1:54399/postgres"
   ```
6. **Admin email** (VPS):
   `docker exec -i supabase-db psql -U postgres -c "insert into app_private.settings(key,value) values ('admin_email','<you>@gmail.com') on conflict (key) do update set value = excluded.value"`
7. **Caddy**: back up the Caddyfile, replace the `proyek.bullsh.id { ... }` block with
   `deploy/Caddyfile.proyek`, then `sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy`.
8. **Google Console**: add `https://proyek.bullsh.id/auth/v1/callback` as an authorized redirect URI
   and `https://proyek.bullsh.id` as an authorized JavaScript origin.
9. Log in with the admin Google account; approve users at `/admin`.

## 2. Update

```sh
git archive HEAD | ssh bullshid 'rm -rf ~/apps/llotre/app.new && mkdir ~/apps/llotre/app.new && tar -x -C ~/apps/llotre/app.new && rm -rf ~/apps/llotre/app && mv ~/apps/llotre/app.new ~/apps/llotre/app'
ssh bullshid 'cd ~/apps/llotre/supabase-docker && docker compose -f docker-compose.yml -f ../app/deploy/docker-compose.override.yml up -d --build web'
```
New migrations: step 5 again (`db push` only applies the missing ones).

## 3. Backups

`deploy/backup.sh` (pg_dump of public/app_private/auth/cron + attachments tarball, 14 days kept).
Cron line is in the script header. Pull a copy off the VPS regularly; do one test restore into a
scratch container before relying on it.

## 4. Admin access

- Studio: `ssh -N -L 8000:127.0.0.1:21221 bullshid`, open http://localhost:8000 (DASHBOARD_USERNAME/PASSWORD).
- psql: `ssh bullshid docker exec -it supabase-db psql -U postgres`.
