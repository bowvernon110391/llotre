# KanGbang — Trello-like Kanban Web App

> Working plan. Brainstorm decisions locked in from 2026-12-21 Q&A.
> Target domain: **proyek.bullsh.id** (VPS).

---

## 1. Product Summary

A multi-user, Trello-style kanban board app:

- Google-only login (Supabase Auth OAuth). **Admin = the Google account matching `ADMIN_EMAIL`** (auto-approved); everyone else needs admin approval.
- UI language: **English**.
- Boards → Lists → Cards with smooth drag & drop (reorder within & between lists, touch-friendly).
- Board sharing: owner + invited members (by email).
- Rich cards: description, colored labels, due dates, checklists/subtasks, comments, attachments, covers.
- Extras in v1: activity log / card history, archive & restore, board backgrounds, in-app notification bell, dark mode, search/filter, mobile responsive layout.
- Real-time in v1: live list/card CRUD, live comments, live checklist/label/description edits, presence (who's viewing the board now).
- Full-stack: **Next.js (App Router) + TypeScript + Tailwind**, **self-hosted Supabase** (Postgres + Auth + Realtime) in Docker on the VPS, **attachments stored on VPS local disk**, deployed with **Docker Compose + Caddy** (auto HTTPS).

---

## 2. Locked Decisions

| Area | Decision |
|---|---|
| Scope | Full-stack multi-user with auth |
| Frontend | Next.js (App Router) + TypeScript + Tailwind CSS |
| Backend/DB | Self-hosted Supabase (Postgres, GoTrue Auth, Realtime) on the VPS |
| Auth | Google OAuth only; account whose email = `ADMIN_EMAIL` becomes admin (auto-approved); everyone else = `pending` until approved by admin. (Changed from "first signup = admin": a stranger could sign up first on the public domain.) |
| UI language | English |
| Ordering | String fractional-index keys (`fractional-indexing` npm lib), `text collate "C"` column — no rebalancing ever |
| Mutations | Client-side `supabase-js` directly against PostgREST (RLS enforces access) for board ops; Next.js route handlers only for uploads/downloads and admin (service-role) paths |
| Local dev | Supabase CLI (`supabase start`) on the dev machine; same migrations pushed to the self-hosted prod stack |
| Board sharing | Owner + invited members by email (owner/editor for v1) |
| Realtime | Full: cards/lists CRUD, comments, checklist/label/description, presence avatars. Transport = **Realtime Broadcast fired from DB triggers** (`realtime.broadcast_changes`) on private channels, not `postgres_changes` |
| Attachments | Local disk on VPS, served via authenticated Next.js route handler |
| Drag & Drop | `@dnd-kit` — smooth sorting within and across lists, keyboard + touch sensors, drag overlay |
| Design | Trello-like clean blue/card style (board bg `#0079BF` default, 272px lists, white cards), dark mode |
| Extras v1 | Activity log, archive/restore, board backgrounds, notification bell, search/filter, responsive mobile |
| Deploy | Docker Compose + Caddy reverse proxy on the VPS, domain `proyek.bullsh.id` |
| Phase order | Vertical slices: foundations **+ skeleton deploy** → core board → extras → realtime → prod hardening |

---

## 3. Architecture

```mermaid
flowchart LR
    subgraph VPS["VPS — proyek.bullsh.id"]
        CADDY["Caddy<br/>(TLS, reverse proxy)"]
        NEXT["Next.js app<br/>(Docker, :3000)"]
        VOL["attachments/<br/>(Docker volume)"]

        subgraph SUPABASE["Self-hosted Supabase (Docker Compose)"]
            KONG["Kong API gateway"]
            AUTH["GoTrue Auth<br/>(Google OAuth)"]
            PG[("PostgreSQL<br/>+ RLS")]
            RT["Realtime<br/>(websockets + presence)"]
        end
    end

    USER["Browser"] -- HTTPS --> CADDY
    CADDY -- "/" --> NEXT
    CADDY -- "/auth/v1, /rest/v1, /realtime/v1" --> KONG
    NEXT -- "supabase-js (server-side)" --> KONG
    USER -- "WS realtime" --> CADDY
    NEXT -- "save/read files" --> VOL

    KONG --> AUTH
    KONG --> PG
    KONG --> RT
    AUTH --- PG
    RT --- PG
```

- **Routing**: Caddy terminates TLS for `proyek.bullsh.id`; `/` → Next.js container; Supabase endpoints (`/auth/v1`, `/rest/v1`, `/realtime/v1`) → Kong (Supabase gateway). Single origin, so no CORS pain.
- **Data access**: Server components load the initial board snapshot with the **user's session cookie** (`@supabase/ssr`) so RLS applies. Board mutations go **directly from the browser** via `supabase-js` → Kong → PostgREST (RLS is the security boundary; avoids an extra Next.js hop per drag). `service_role` key is only used server-side in narrow admin paths (approve/reject user) and never shipped to the client.
- **Kong / Studio**: only `/auth/v1`, `/rest/v1`, `/realtime/v1` are exposed through Caddy. Supabase Studio and Postgres are **never public** — reach them via SSH tunnel.
- **Attachments**: binary files written to a Docker volume (`/data/attachments`), metadata row in `attachments`. Download route `GET /api/attachments/[id]` checks session + board membership, then streams the file. Never expose the volume publicly.
- **Realtime**: browser subscribes directly to Postgres changes via Supabase Realtime (`postgres_changes`) scoped per board, plus a presence channel `board:{id}`.
- **State model**: Board page is an SSR shell that loads the board snapshot into a client store (Zustand). The store exposes a single `applyPatch({table, op, row})` API from Phase 1 on — used by local optimistic updates, by server responses, and later by realtime events — so Phase 3 is wiring, not a refactor. Concurrent edits are last-write-wins per field (acceptable for v1).

> ✅ **VPS capacity**: confirmed **8 GB RAM** (2026-12-21) — enough for the full self-hosted Supabase stack (≈10 containers) alongside Next.js + Caddy. No service trimming strictly needed, though disabling unused Supabase services (functions/imgproxy/analytics) is still a nice optimization.
>
> Original note: self-hosted Supabase (≈10 containers incl. Postgres, Kong, GoTrue, Realtime, Studio, functions, imgproxy…) wants **≥ 4 GB RAM** alongside Next.js.

---

## 4. Data Model (Postgres)

All tables in `public`, protected by **Row Level Security**. Positions are **string fractional-index keys** (`position text collate "C" not null`, generated client-side with `generateKeyBetween(prev, next)`) — keys never run out, so no rebalance logic. Emails are stored **lower-cased** (or `citext`).

### 4.1 Tables

```sql
-- users (mirrors auth.users via trigger)
profiles (
  id uuid pk references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  role text not null default 'member',        -- 'admin' | 'member'
  status text not null default 'pending',     -- 'pending' | 'approved' | 'rejected'
  created_at timestamptz default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references profiles(id)
)

boards (
  id uuid pk default gen_random_uuid(),
  title text not null,
  background text not null default 'blue',    -- key of preset bg (color/gradient/image)
  owner_id uuid not null references profiles(id) on delete restrict,  -- transfer ownership before deleting a user
  archived_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
)

board_members (
  board_id uuid references boards(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  role text not null default 'editor',        -- 'owner' | 'editor' (viewer later)
  created_at timestamptz default now(),
  primary key (board_id, user_id)
)

board_invites (
  id uuid pk default gen_random_uuid(),
  board_id uuid references boards(id) on delete cascade,
  email text not null,
  role text not null default 'editor',
  invited_by uuid references profiles(id),
  accepted_at timestamptz,
  created_at timestamptz default now(),
  unique (board_id, email)
)

lists (
  id uuid pk default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  title text not null,
  position text collate "C" not null,
  archived_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
)

cards (
  id uuid pk default gen_random_uuid(),
  list_id uuid not null references lists(id) on delete cascade,
  board_id uuid not null references boards(id) on delete cascade,  -- denormalized, trigger-maintained
  title text not null,
  description text,
  position text collate "C" not null,
  cover_color text,                            -- optional color cover
  cover_attachment_id uuid,                    -- optional image cover (FK added below)
  due_date timestamptz,
  due_complete boolean not null default false,
  archived_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
)

labels (
  id uuid pk default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  name text,
  color text not null
)

card_labels (
  card_id uuid references cards(id) on delete cascade,
  label_id uuid references labels(id) on delete cascade,
  primary key (card_id, label_id)
)

-- NEW: card assignees (needed for "filter by member" and 'card_assigned' notifications)
card_members (
  card_id uuid references cards(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (card_id, user_id)
)

-- NEW: starred boards (the /boards page has a "starred" section)
board_stars (
  board_id uuid references boards(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (board_id, user_id)
)

checklists (
  id uuid pk default gen_random_uuid(),
  card_id uuid not null references cards(id) on delete cascade,
  title text not null default 'Checklist',
  position text collate "C" not null
)

checklist_items (
  id uuid pk default gen_random_uuid(),
  checklist_id uuid not null references checklists(id) on delete cascade,
  text text not null,
  completed boolean not null default false,
  position text collate "C" not null
)

comments (
  id uuid pk default gen_random_uuid(),
  card_id uuid not null references cards(id) on delete cascade,
  author_id uuid not null references profiles(id),
  body text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
)

attachments (
  id uuid pk default gen_random_uuid(),
  card_id uuid not null references cards(id) on delete cascade,
  uploader_id uuid not null references profiles(id),
  filename text not null,                      -- original name
  stored_name text not null,                   -- uuid on disk under /data/attachments
  mime text not null,
  size_bytes bigint not null,
  created_at timestamptz default now()
)
alter table cards
  add constraint cards_cover_attachment_fk
  foreign key (cover_attachment_id) references attachments(id) on delete set null;

activities (
  id uuid pk default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  card_id uuid references cards(id) on delete set null,
  actor_id uuid references profiles(id),
  type text not null,                          -- e.g. 'card_created','card_moved','comment_added',...
  data jsonb not null default '{}',
  created_at timestamptz default now()
)

notifications (
  id uuid pk default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  type text not null,                          -- 'card_assigned'|'mentioned'|'board_invited'|'due_soon'|...
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz default now()
)
```

### 4.2 Rules & helpers

- **Signup trigger** (`on auth.users insert`, `security definer`): insert `profiles` row with `status='pending'`; **if `lower(new.email)` = `app_private.settings['admin_email']` → `role='admin', status='approved'`**. The row is inserted by `supabase/seed.sql` locally and by a one-off SQL insert on prod (a table instead of a DB GUC, since `alter database` needs superuser).
- **Helper functions** (security definer, **`set search_path = public`**, `stable`, to avoid recursive RLS on `board_members`):
  - `is_approved()` → current user's profile.status = 'approved'
  - `is_board_member(board_id)` → exists in `board_members`
  - `is_board_owner(board_id)`
  - `is_admin()`
- **RLS summary**:
  - `profiles`: user can read own row + profiles of co-members; admin reads/updates all; users can update own `full_name`/`avatar_url` only.
  - `boards` / lists / cards / labels / checklists / comments / attachments metadata / activities: SELECT/INSERT/UPDATE/DELETE gated by `is_board_member(board_id)` and `is_approved()`. Only owner can delete a board or change membership.
  - `board_members` / `board_invites`: owner manages; members read.
  - `notifications`: `user_id = auth.uid()` only.
- **Auth gate (`web/proxy.ts`, Next 16 renamed middleware → proxy)**: approved check in the proxy — `pending`/`rejected` users land on `/pending` page; `/admin` only for admin. To avoid a DB hit per request, put `status`/`role` into the JWT via a GoTrue **Custom Access Token hook**; after approval the user's session is refreshed (the `/pending` page polls + calls `refreshSession()`). RLS still re-checks `is_approved()` in the DB, so a stale JWT can't bypass it.
- **Invite acceptance**: done by a DB trigger when a profile flips to `approved` (and on insert for already-approved re-logins): matching `board_invites` (by lower-cased email) → `board_members`. Not tied to the login callback, so it can't be skipped.
- **Cross-board card moves**: not supported in v1 (enforced by trigger) so denormalized `board_id` on children never goes stale.
- **Activities**: written by triggers using `auth.uid()` as actor (works because mutations go through PostgREST with the user's JWT).
- **Realtime**: per-table `after insert/update/delete` triggers call `realtime.broadcast_changes('board:' || board_id, ...)`; `realtime.messages` RLS policy allows `select` only when `is_board_member()` for the channel's board id.

---

## 5. Routes & Pages (Next.js App Router)

```
/                      → redirect to /boards (or /login)
/login                 → Google sign-in button, minimal Trello-style hero
/pending               → "Your account is awaiting admin approval" screen
/admin                 → user approval table (admin only)
/boards                → board grid, starred/owned/shared sections, create board
/boards/[id]           → main kanban view (lists + cards, DnD, presence avatars)
/boards/[id]?card=ID   → card detail modal (search param, deep-linkable)
/boards/[id]/settings  → title, background, members & invites, archive view
/api/attachments              → POST upload (streamed, size-checked)
/api/attachments/[id]  → authenticated file download / DELETE
/api/admin/users/[id]  → approve / reject (service-role)
/auth/callback         → Supabase OAuth PKCE exchange
```

- Card modal is driven by the `?card=` search param (shallow `router.push`) instead of intercepting routes: deep links work, the board stays mounted, and it avoids intercepting-route quirks. The card data already lives in the Zustand store.
- Board mutations live in `lib/mutations/*.ts` (client `supabase-js` + optimistic `applyPatch`); route handlers only for attachments and admin.

---

## 6. UI / UX Design (Trello-like)

**Visual language**
- Font: Inter (or system UI stack). Base colors: Trello blue `#0079BF`, lists `#F1F2F4` bg, cards white with `1px` border + soft shadow, hover lift.
- Board header bar (translucent dark over background): board title (inline edit), member avatar stack, filter button, search, notification bell, app menu.
- Lists: 272px wide columns, sticky header with menu (rename, sort, archive, delete), "Add a card" composer at bottom, horizontal scrolling board.
- Cards: title, label chips (top), cover image/color, badges row (due date w/ red when overdue, description icon, checklist progress `2/5`, comments count, attachments count).
- Card modal: title, "in list X", labels picker, due date picker, description (markdown-lite), checklists with progress bar, attachments (upload + inline image preview), comments with avatar + relative time, activity/history tab.
- Board backgrounds: presets (colors + gradients); user uploads planned in Phase 6. No external hotlinks.
- **Dark mode**: Tailwind `dark:` class strategy, toggle in menu, persisted in localStorage (`next-themes`), respects system default.
- **Mobile responsive**: board columns scroll horizontally with snap, card modal becomes full-screen sheet, sidebar/drawer for board nav, touch drag via dnd-kit touch sensor (long-press to drag).
- **Notifications bell**: unread badge, dropdown list, marks read, links to card/board.
- **Search/filter on board**: filter bar by text, labels, due date (overdue / due soon / no due), member; collapsible.

**dnd-kit specifics**
- `DndContext` at board level, `SortableContext` for lists and for each list's cards (shared vertical/horizontal strategies).
- Sensors: `PointerSensor` (distance 6px activation), `TouchSensor` (delay 150ms, tolerance 8px), `KeyboardSensor` (sortableKeyboardCoordinates).
- `DragOverlay` rendering a detached card/list preview; collision detection `closestCorners`.
- Position calculation: `generateKeyBetween(prevKey, nextKey)` from `fractional-indexing`; no rebalance needed. If two users drop at the same spot simultaneously and get equal keys, tie-break the sort by `id`.
- Mutations are optimistic; server confirms the row; realtime echoes deduped by id + `updated_at`.

---

## 7. Realtime Design

- **Board channel** `board:{boardId}` (private channel, `config: { private: true }`):
  - **Broadcast from DB triggers** (`realtime.broadcast_changes`) instead of `postgres_changes`. Why: `postgres_changes` does not apply RLS/filters to DELETE events, only sends the PK on delete without `replica identity full`, and checks RLS per subscriber per change (scales poorly). Trigger broadcast sends one message to an authorized topic.
  - `board_id` is denormalized onto `cards`, `comments`, `checklists`, `checklist_items`, `card_labels`, `card_members` (kept in sync by triggers) so every trigger knows its topic without joins.
  - Patch types: `INSERT/UPDATE/DELETE` → `applyPatch` in Zustand store, ignoring own optimistic echoes.
  - Self-hosted note: realtime JWT is set with `supabase.realtime.setAuth(accessToken)` and must be refreshed when the session token rotates.
  - `activities` inserts → append to activity feed + bump activity toast.
  - `notifications` channel per user `user:{userId}` for the bell badge.
- **Presence channel** `board:{boardId}` presence: `{ user_id, full_name, avatar_url, card_id? }` — header shows avatar stack; presence on a card shows "viewing".
- **Resilience**: `supabase.realtime` auto-reconnects; on reconnect/resubscribe → refetch full board snapshot to close gaps. RLS on realtime is enforced via Postgres changes authorization (Realtime Authorization / `realtime.messages` policies or RLS-backed subscription).
- **Attributes/triggers**: DB triggers set `updated_at`, write `activities` rows, create `notifications` (e.g. comment on your card, added to board), and maintain denormalized `board_id`.

---

## 8. Security & Ops Notes

- Only `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` in browser; `SUPABASE_SERVICE_ROLE_KEY` server-only, used only in admin approval & notification helpers.
- Google OAuth client (Google Cloud Console): redirect URI `https://proyek.bullsh.id/auth/v1/callback` (+ `http://localhost:54321/auth/v1/callback` for dev). Configure allowed redirects in self-hosted GoTrue (`SITE_URL`, `ADDITIONAL_REDIRECT_URLS`).
- Attachments: whitelist/limit (default max **10 MB**, allow images/pdf/zip/docs), random `stored_name`, `Content-Disposition: attachment` unless inline image, `X-Content-Type-Options: nosniff`; validate board membership before streaming. Upload via a **route handler with streaming** (server actions cap bodies at 1 MB by default); enforce the limit in the handler *and* Caddy `request_body max_size`. Container user must own the volume (Next standalone runs as non-root `nextjs`). Deleting a card/attachment row must also delete the file (cleanup job for orphans).
- Scheduler: use **`pg_cron`** (bundled in the Supabase Postgres image) for due-soon notifications and orphan cleanup — no extra cron container.
- Backups: nightly `pg_dump` + attachments volume tar, **copied off the VPS** (a backup on the same disk isn't a backup). Test a restore once.
- Self-hosted Supabase compose: use official `supabase/docker` setup, generate new JWT secret/anon/service keys, disable unused services (functions, imgproxy, analytics) to save RAM.

---

## 9. Project Structure (planned)

```
KanGbang/
├─ PLAN.md
├─ docker-compose.yml            # next app + caddy (+ supabase stack in supabase/docker-compose.yml)
├─ Caddyfile
├─ supabase/
│  ├─ config.jsonc               # Supabase CLI (local dev)
│  ├─ seed.sql                   # admin_email for local dev
│  ├─ tests/smoke.sql            # RLS/trigger smoke test (rolled back)
│  ├─ docker/                    # official self-hosted stack for prod (trimmed)
│  └─ migrations/                # Supabase CLI format (timestamped); applied locally by `supabase start`,
│     │                          # to prod with `supabase db push --db-url ...` over SSH tunnel
│     ├─ <ts>_schema.sql
│     ├─ <ts>_rls.sql
│     ├─ <ts>_triggers.sql
│     └─ <ts>_realtime.sql
├─ web/                          # Next.js app
│  ├─ app/
│  │  ├─ layout.tsx, globals.css
│  │  ├─ (auth)/login, pending, auth/callback
│  │  ├─ (app)/boards, boards/[id], boards/[id]/settings, admin
│  │  └─ api/attachments, api/admin
│  ├─ components/board|card|ui|layout|admin
│  └─ lib/  (supabase clients, auth, positions, realtime, store, mutations/)
└─ README.md
```

---

## 10. Phases

### Phase 0 — Foundations
- [x] ~~Verify VPS specs~~ — **8 GB RAM confirmed**; still check Docker availability & note dev machine setup.
- [x] Scaffold `web/` (Next.js 16.5 App Router, React 19, TS, Tailwind 4, ESLint, `@supabase/ssr`, `supabase-js`, `@dnd-kit/*`, `zustand`, `next-themes`, `fractional-indexing`, `date-fns`). Supabase CLI 3.7 is a devDependency of `web/`.
- [x] Local Supabase via **Supabase CLI** (`supabase start`); `web/.env.local`. Running stack ≈ 1 GB RAM.
- [x] Write migrations: schema, RLS, helpers, triggers (signup → pending/admin, invite auto-accept, activity, notifications, updated_at, denormalized board_id, broadcast), `realtime.messages` policies, custom access token hook. Smoke test `supabase/tests/smoke.sql` passes.
- [x] Google OAuth (dev): login page + `/auth/callback` + `/auth/signout` + `proxy.ts` gate + `/pending` (auto-continues after approval). Unauthenticated redirects verified; **real Google login still to be clicked through by user**.
- [x] Seed: `admin_email` only (a sample board needs a real logged-in owner; create it via the UI).
- [x] Minimal `/admin` approve/reject/revoke (`/api/admin/users/[id]`, service role).
- [ ] **Skeleton deploy to `proyek.bullsh.id`**: trimmed self-hosted Supabase + Caddy + Next.js "hello + Google login" — proves TLS, Kong routing, OAuth redirects and websocket upgrade through Caddy before any features are built. *(Skipped for now at user's choice; do before Phase 3.)*

### Phase 1 — Core Board (vertical slice) — done 2026-12-21
- [x] `/boards` grid (starred / yours / shared) + create (background + optional To Do/Doing/Done) + star/unstar; rename inline in board bar; delete in settings.
- [x] Zustand board store **per board via React context** (no module global → no SSR cross-request leak) with `applyPatch`; `boardState()` for event handlers.
- [x] Board view: lists CRUD + inline rename + archive/delete, "Add a card" composer (bottom + top), card quick-edit (rename/archive/delete).
- [x] dnd-kit DnD: reorder cards within list, move across lists (live during drag), reorder lists — optimistic + string fractional keys. Verified persisted after reload.
- [x] Board settings: title/background, members (remove/leave), invite by email (approved users added instantly by trigger), cancel invite, delete board (type title).
- [x] Admin approval page `/admin`.
- [x] Basic Trello-like styling (header, 272px lists, cards, menus, skeletons via `loading.tsx`).
- Notes: Next 16 `cacheComponents` is on → every per-request route needs a `loading.tsx` (Suspense) and `getSupabaseServer()` calls `await io()`. dnd-kit needs `DndContext id={useId()}` to avoid hydration mismatch.

### Phase 2 — Card Details & Extras
- [x] Card modal (`?card=` via `history.pushState`, deep-linkable, client-only render): title, description (linkified), labels, members, due date + complete, cover color/image, move, archive/restore/delete.
- [x] Labels CRUD per board (16 colours) + label chips on cards.
- [x] Checklists/items (rename, check, hide checked, delete) with progress bar + `done/total` badge on cards.
- [x] Comments (add, edit, delete own) + comment count badge.
- [x] Attachments: `POST /api/attachments` (multipart, 10 MB, mime whitelist, RLS-checked), `GET/DELETE /api/attachments/[id]` (inline only for raster images, `nosniff` + sandbox CSP), image thumbnails, make/remove cover. Deleted files cleaned via `deleted_files` queue (service-role RPCs, swept on upload/delete). `/api` excluded from `proxy.ts` (it buffers bodies).
- [x] Archive & restore: "Archived" popover in board bar (cards + lists, restore/delete).
- [x] Activity: card modal "Show details" merges activities with comments; board "Activity" popover (latest 50, links open card).
- [x] Notification bell (unread badge, mark all read on open, links deep-open the card; polls every 60 s until Phase 3). `due_soon` via `pg_cron` every 15 min (once per card+due date).
- [x] Filter panel: text, members, due (overdue / next day / none / complete), labels; clear button.
- [x] Dark mode toggle (`next-themes`, class strategy, system default). Background picker already in create + settings. Mobile: lists snap-scroll, modal full-screen under `sm`.
- Known: one unexplained case where a reordered card's position reverted to its original key (not reproducible after; watch for it in Phase 3 testing).

### Phase 3 — Realtime & Presence
- [x] Realtime wiring (`components/board/board-realtime.tsx`): private `board:{id}` channel, trigger broadcasts → `applyPatch`; new members get their profile fetched; being removed → redirect; board deleted → redirect; background follows store (`BoardShell`).
- [x] Echo handling (`lib/pending.ts`): rows with an in-flight local write (incl. the dragged row for the whole drag) hold remote patches; the last held patch is applied 1.5 s after the write settles. Reconnect → full snapshot refetch (`lib/board-snapshot.ts`, shared with SSR).
- [x] Presence: green dot + "viewing now" on header avatars (online first), "X is viewing" on card tiles, "also viewing" in the card modal (tracks `?card=`).
- [x] Per-user `user:{id}` channel for the bell (5-min poll kept as safety net).
- [x] Two-account test via `web/scripts/realtime-smoke.mjs` (local-only second user `tester2@example.com`): both directions verified (insert / rename / comment from script appeared in browser; browser rename reached script; presence + card viewing seen both ways); non-member channel join rejected (`Unauthorized`).
- Observed: local broadcasts sometimes arrive in ~2–6 s batches instead of instantly — check latency on the VPS before tuning. Reconnect resync is implemented but not yet exercised (needs a network drop test).

### Pre-deploy hardening — done 2026-12-21
- [x] Migration `000012_hardening`: format/length checks (background, hex colours, label name, description, checklist title, invite email, attachment filename/mime/stored_name); profiles sanitized by trigger (https-only avatar, trimmed name, never blocks signup); `cards.created_by` / `board_invites.invited_by` locked to `auth.uid()` for client writes; no client INSERT on `attachments` (upload route inserts with service role after an RLS card check; activity actor = `uploader_id`).
- [x] Tests: `supabase/tests/hardening.sql`; `smoke.sql` + `share_links.sql` still pass; `web/scripts/upload-smoke.mjs` (upload/delete/bogus card/headers).
- [x] Friendly write errors (`lib/errors.ts`), network throws roll back optimistic patches; API routes no longer echo DB messages.
- [x] Security headers in `next.config.ts` (nosniff, frame DENY, referrer, permissions, HSTS, minimal CSP on pages), `poweredByHeader: false`.

### Phase 4 — Production hardening (`proyek.bullsh.id`; skeleton already deployed in Phase 0)
- 2026-12-21 decisions: VPS = Ubuntu 24.04, 4 CPU / 7.7 GB, Docker 29 + Compose v5. **Host Caddy 2.6.2 (systemd) already owns 80/443** → reuse it (site block `deploy/Caddyfile.proyek`), no Caddy container. `proyek.bullsh.id` currently points to Planka (:21210) → **replace it** with Llotre. Supabase = official `docker/` dir (pinned commit) + `deploy/docker-compose.override.yml` (images pinned to the local CLI versions, storage/imgproxy/functions/pooler disabled, 127.0.0.1 ports 21220 web / 21221 gateway / 21222 db). Runbook: `deploy/README.md`. `web/Dockerfile` (standalone) builds and runs locally.
- [x] **LIVE 2026-12-21** at https://proyek.bullsh.id (admin logged in via Google). Stack in `~/apps/llotre` (see `deploy/README.md`).
- [x] Compose: official Supabase docker + `deploy/docker-compose.override.yml` + `web` (standalone image, attachments volume).
- [x] Host Caddy block (`deploy/Caddyfile.proyek`): `/auth/v1`, `/rest/v1`, `/realtime/v1` → gateway; `/` → web.
- [x] GoTrue prod config + Google creds + Console redirect URI.
- [x] Migrations 001–013 on prod, `admin_email` set. Lessons: self-hosted doesn't auto-grant public tables (→ 000013); standalone route-handler origin is `0.0.0.0:3000` behind Caddy (→ relative redirects in `/auth/*`).
- [x] Backups: `deploy/backup.sh` nightly cron 03:15 (first run 20261221-1857). Test restore OK (10 boards). Off-VPS copy and uptime check: not wanted for now (user's call).
- [x] Lock down: ufw active, default deny; only 22/80/443(+udp) + rustdesk open. Llotre/Supabase ports bind 127.0.0.1 (Studio/psql via SSH tunnel). Planka stopped (data kept).
- [ ] Security checklist: service key server-only, attachment limits, RLS spot-checks, HTTPS-only cookies.

### Phase 5 — Rich text + auto-approve — done + deployed 2026-12-21
Decisions (user): Tiptap v3 WYSIWYG; description = click-to-edit with Save/Cancel; comments use the same editor with @mention as a Tiptap node; fixed toolbar + markdown input rules + slash menu + bubble menu; code highlighting (lowlight); clickable task checkboxes in read view; paste/drop image → card attachment + inline image. Storage stays **markdown text** (`cards.description`, `comments.body`); mention markup `@[Name](uuid)` unchanged (SQL mention regex keeps working). Auto-approve = **only users who join through a valid share link**, admin toggle in `/admin`, default **ON**, existing pending users untouched.

**A. Auto-approve (migration `000014_auto_approve`)**
- [x] `app_private.settings` row `auto_approve_share_links = 'on'` (insert … on conflict do nothing).
- [x] RPCs: `get_app_settings()` (admin only, jsonb), `set_app_setting(key, value)` (admin only, whitelisted key/values), `auto_approve_enabled()` (any signed-in user; join page wording). Explicit grants.
- [x] `join_board_by_link`: pending + setting on → profile `approved` (+ `reviewed_at`; trigger accepts queued invites) → member → result `'approved'`. Rejected stays rejected; setting off = current queue behaviour.
- [x] Join button: on join of a previously pending user → `auth.refreshSession()` (JWT `app_status`) before navigating. Join page hides "needs approval" note when auto-approve is on.
- [x] `/admin`: "Settings" card with the toggle.

**B. Markdown editor (`components/editor/`)**
- [x] Deps: `@tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/markdown @tiptap/extension-list @tiptap/extension-image @tiptap/extension-code-block-lowlight lowlight @tiptap/extension-mention @tiptap/suggestion @tiptap/extensions`.
- [x] Shared extension set (markdown in/out, line breaks kept for old plain-text descriptions, links open in new tab, images, task list, code block + lowlight, mention node ⇄ `@[Name](uuid)`).
- [x] `RichEditor` (toolbar, bubble menu, slash menu, @mention picker, paste/drop/toolbar image upload, Esc = cancel, Ctrl+Enter = save) and `MarkdownView` (read-only, task checkbox toggles save back).
- [x] Card description → RichEditor/MarkdownView; comments (new + edit + display) → same; `uploadAttachments` returns created rows.
- [x] Prose CSS (`.md` in globals.css, light/dark); replace `Linkified`.
- [x] Verify: lint + tsc + build; browser check (markdown shortcuts, slash, @mention → `@[Name](uuid)` + notification, read-view checkbox saves, Esc layering, image paste → attachment + inline, lightbox); `share_links.sql` covers auto-approve. Untested: real Google pending user end-to-end join.
- [ ] Deploy (commit → archive → `up -d --build web`, SQL for 000014 given to user).

### Phase 6 — Uploaded board backgrounds (image / GIF / Lottie) — built + deployed 2026-12-22 from `feature/board-backgrounds`
**As built: A–D are done.** Differences from the plan below:
- `boards.background_upload` jsonb summary (`{id, kind, animated}`, written only by triggers) instead of a FK column, so the normal boards row/broadcast carries it. Members may delete `board_backgrounds` rows directly (RLS).
- Resizing and stills happen on the server with `sharp` (JPG/PNG → WebP max 2560 px, EXIF dropped), not in the browser. Lottie has no still: grids show the colour, motion off shows a frozen middle frame.
- Tests: `supabase/tests/board_uploads.sql`, `web/scripts/background-smoke.mjs`.

Decisions (user): no animated presets; users **upload** a background: JPG, PNG, GIF or Lottie `.json`, all shipped together, **10 MB max** each. Anyone who can change the background today can upload. Animation plays when the board uses an animated file; each user can turn it off, saved **per account**. Existing colours/gradients stay. Proposed additions: WebP, dark overlay.

**A. Database (new migration)**
- [ ] `board_backgrounds`: id, board_id (cascade), uploader_id, kind (`image` / `lottie`), animated, stored_name, still_name (nullable), mime, size_bytes, created_at. RLS select = same visibility as the board; no client insert/update/delete; explicit grants.
- [ ] `boards.background_upload_id` (nullable; a uuid does not fit the `boards.background` format check) with a FK that guarantees the upload belongs to the same board. `boards.background` stays as the fallback colour. `boards.background_dim` (0–80) for the overlay. Column update grants.
- [ ] Delete trigger queues both files in `app_private.deleted_files`. One upload kept per board: replacing or removing it deletes the old row.
- [ ] `profiles.animate_backgrounds boolean not null default true` + column update grant; changing it must not broadcast to boards.

**B. Upload + serving**
- [ ] `POST /api/backgrounds` (board_id, file, optional still): approved user + same permission as `boards_update`, service-role insert, 10 MB limit. Check file signatures, not just the browser's mime type. No SVG.
- [ ] Lottie validation on the server: parses as JSON, expected structure, sane dimensions/frame rate/duration, layer count cap, **no expressions, no external asset URLs** (embedded raster images only).
- [ ] `GET /api/backgrounds/[id]` (+ still variant): RLS-checked, `nosniff`, sandbox CSP, private immutable cache (new id per upload). `DELETE` = back to colour.
- [ ] Browser side: downscale large JPG/PNG before upload; capture a still frame for GIF/animated WebP/Lottie.

**C. Display**
- [ ] `components/board/board-background.tsx` used by `BoardShell`: fallback colour → still → full file, cover, `aria-hidden`, `pointer-events: none`, behind header and lists, plus the dark overlay. Load failure keeps the colour.
- [ ] Lottie via `lottie-web` light build (no expressions), lazy-loaded only on boards that need it; destroyed on change/unmount.
- [ ] Pause Lottie on hidden tab, during drag, and when the route is left (hidden Activity). GIFs cannot be paused → swap to the still when motion is off.
- [ ] No header `backdrop-blur` while something is animating.
- [ ] Boards grid + admin show the still (or the colour), never the animation. Join page shows the colour only (visitor is not a member yet).
- [ ] Background and overlay changes keep applying live for other members.

**D. UI**
- [ ] Board settings: upload / replace / remove, preview, overlay slider, progress and clear errors. The create dialog keeps colours only (no board to attach a file to yet).
- [ ] "Animate backgrounds" switch in the board bar (md+) and `BoardMenu` (mobile), shown only on animated boards; optimistic with rollback. `prefers-reduced-motion` always wins.

**E. Verify**
- [x] Lint + tsc + build; each file type, oversized/fake/malicious files rejected, non-member gets 404; pause on switch and during drag; live swap without reload; mobile drawer switch.
- [ ] Manual: real Lottie/GIF files, smooth drag on a weak laptop and a phone, second user sees the change live, device reduced-motion setting.
- [x] Deploy: migration 000018 before web (backup already covers the attachments folder). Rollback image on the VPS: `llotre-web:pre-backgrounds`.

Risks: a 10 MB background is downloaded by every member on first open (mobile data, VPS bandwidth). A valid Lottie can still be heavy enough to slow the board for everyone; the per-user switch is the escape hatch, so it must stay usable on a slow board.

### Phase 7 — Board chat — built + DEPLOYED 2026-12-22 from `feature/board-chat` (rollback image on the VPS: `llotre-web:pre-chat`)
**As built: A–F are done and tested locally.** Differences from the plan below:
- Clients have no direct access to the message tables; all reads and writes go through `chat_*` database functions.
- Retention runs hourly (at most 5,000 messages per board per run). File cleanup runs inside the web container (`web/instrumentation.ts`: 1 minute after start, then hourly), so **no VPS cron or secret route is needed**.
- Emoji picker = `emoji-mart` with bundled data.
- **Emoji on desktop** (user): button in the chat box opens the picker; typing `:smi` suggests emoji and `:smile:` converts (`lib/emoji.ts`). Touch devices use their own keyboard.
- **Live formatting while typing** (user, after trying it; replaces "plain text box" below): Tiptap box on desktop (`components/chat/chat-rich-input.tsx`, loaded when a chat is first opened), plain box on touch screens and while loading. No toolbar or slash menu. `lib/chat-doc.ts` converts between markdown and the editor using the same parser that draws sent messages; stored messages are still markdown.
- The retention notice also appears for boards set to "never" (it says messages are kept).
- While a header popover (bell, filter…) is open, the chat panel hides so it can't cover it.
- Tests: `supabase/tests/board_chat.sql`, `web/scripts/chat-probe.mjs` (needs the dev server).
- Still manual: a real phone (keyboard, button placement), two real accounts, a real network drop.

Decisions (user): floating button bottom right on every signed-in page; **one room per board** (no global room, no DMs). Admin can read every room, read-only, and users are not notified of it. V1 includes @mentions, card chips, edit, image/file uploads, emoji reactions, replies and typing indicator. Chat badge for all messages, bell only for @mentions. On phones the button floats, hidden while dragging or in a card. Authors delete their own messages; the board owner can delete any.

Formatting (user): checklist-style inline markdown + line breaks, code blocks, quotes and simple lists, plus images. Composer is a plain text box: no toolbar, no shortcuts, no live formatting. Desktop: Enter sends, Shift+Enter adds a line; phone: Enter adds a line, the button sends. Reactions use a full emoji picker.

History (user): the board owner can clear the chat at any time and set automatic deletion (30 days / 3 months / 1 year / never; **default 1 year**). Only uploaded images show inline, not images from external links. People see a notice about it when they first open the room.

Proposed defaults: new members see all history that still exists; max 4,000 characters per message; up to 5 files per message, 10 MB each, same allowed types as card attachments; images are uploaded files shown inline, while `![](https://…)` becomes a normal link (loading outside images would expose readers' IP addresses to that site); about 10 messages per 10 s per user; archived boards are hidden from the room list.

Not in V1: DMs, global room, web push, sounds, read receipts, message search, threads, mute per room.

**A. Latency check first (go / no-go)**
- [x] **GO (2026-12-22).** Production, database → laptop on the office network: median 6 ms, slowest 18 ms, 64/64 delivered (steady, burst of 20, after 20 s idle). The 2–6 s batches seen locally did not appear. Script: `web/scripts/realtime-latency-probe.mjs` (throwaway public topic, no app tables). Not covered: the browser's own save request, private-channel authorization, phone networks, many users at once.

**B. Database (migration `000019`)**
- [ ] `chat_messages`: client-generated uuid (a retry can't post twice), `seq` identity for ordering/paging, board_id, author_id, body, reply_to (same board only), created_at, edited_at, deleted_at. Index (board_id, seq).
- [ ] `chat_reactions` (message, user, emoji), `chat_reads` (board, user, last_read_seq; only moves forward), `chat_attachments` (message_id empty until sent; file metadata as in `attachments`).
- [ ] RLS: members read, admin reads (`is_admin()`), only members write. Explicit grants on every table (self-hosted Supabase needs them).
- [ ] RPCs: `chat_send` (membership, length, rate limit, links the sender's own uploads), `chat_edit` (author), `chat_delete` (author or board owner), `chat_rooms` (my rooms, last message, unread count, mention flag).
- [ ] Delete is soft: body, reactions and files are removed, a "Message deleted" placeholder stays so replies still make sense.
- [ ] Joining a board sets the read marker to the latest message, so old history is not counted as unread.
- [ ] Mentions reuse `mention_ids()` / `plain_body()` → `chat_mentioned` notification; an edit notifies only newly added people.
- [ ] Files use the existing `deleted_files` queue; a `pg_cron` job removes uploads never sent after 24 h.
- [ ] Retention: `boards.chat_retention_days` (30, 90, 365 or null = never; default 365), changed only through an owner-only RPC (members can update other board columns). A daily `pg_cron` job hard-deletes expired messages in batches, with their files and reactions.
- [ ] `chat_clear` (owner only): hard-deletes messages, files, reactions and the room's `chat_mentioned` notifications (they contain excerpts). Retention removes the matching notifications too. Replies to a removed message keep their text and lose the quote.
- [ ] Clearing, changing retention: written to the board activity log.
- [ ] Bulk deletes send one "cleared / removed up to seq N" signal, not one broadcast per message.
- [ ] `chat_reads` also stores which retention setting the user has been shown.

**C. Realtime**
- [ ] `chat:{board_id}`: full message/reaction changes, joined only while the room is open. Extend `can_access_topic` (members) and `admin_can_read_topic` (admin receive-only).
- [ ] `user:{id}`: small signal per member for badges and the room list.
- [ ] Typing = presence on the chat channel, since clients may only send presence. Enable presence for `chat:*` in `realtime-hub.ts`; expires after a few seconds.
- [ ] Reconnect: refetch messages after the last known `seq`, with overlap, plus the visible page to pick up edits/deletes.
- [ ] Removed members: close the room at once on the `board_members` delete signal. Server-side, an already-open channel is only re-authorized later, the same limitation board channels have.

**D. Files**
- [ ] `POST /api/chat/files` and `GET /api/chat/files/[id]`: same limits, mime rules and headers as card attachments. Unsent uploads are visible only to the uploader.
- [ ] Scheduled file sweep. Today `sweepDeletedFiles()` only runs on an upload or delete, so files removed by retention would stay on disk until then. Done in the web container instead (see "As built").

**E. UI (`components/chat/`)**
- [ ] One dock mounted once for the whole app (not per page), so the panel and draft survive navigation. Hidden on login, pending and join. The board page tells it which board is open, and whether a drag or card is active.
- [ ] Button with unread badge → on a board opens that room, elsewhere the room list. Back button to all rooms. Desktop: panel about 360×520. Phone: full-screen sheet that behaves with the on-screen keyboard.
- [ ] Layering: below header popovers and modals; must not cover the toaster or "Add a card".
- [ ] Messages: grouped by author and day, older pages load on scroll up, no jump while reading history ("New messages" button), unread divider.
- [ ] Sending: shown at once, failed messages offer retry; Enter sends, Shift+Enter adds a line. Marked read only when the room is open, the tab is visible and the list is at the bottom.
- [ ] @mention picker: extract from `ChecklistInput` (it depends on the board store, which the dock can't use).
- [ ] Card chips: a pasted Llotre card link shows the card title; no access → plain link.
- [ ] Formatting: small block parser (code blocks, quotes, lists, line breaks) on top of `lib/inline-md.ts`, rendered as React elements, never HTML. Checklist items keep their current behaviour.
- [ ] Edit, delete, reply (quote jumps to the original), reactions, paste/drop images with preview, existing lightbox.
- [ ] Emoji picker: library loaded only when opened, emoji data served from our own domain. The database accepts any short emoji value, with a cap on different reactions per message.
- [ ] Board settings → Chat (owner only): automatic deletion and "Clear chat". Clearing asks for confirmation; shortening the period first shows how many messages it will delete.
- [ ] Notice on first open ("Messages here are deleted after 30 days"), shown again when the setting changes. The current period stays visible in the room header.
- [ ] Bell entry for `chat_mentioned` opens the room at that message.
- [ ] Admin on a non-member board: room opens read-only from the board page, no composer, no presence sent, no badge. The UI must not claim that only members can read the chat.

**F. Build order** (branch `feature/board-chat`)
1. Latency check
2. Database + SQL tests
3. Text chat: dock, rooms, unread, history, edit/delete, admin read-only
4. Mentions, card chips, replies, reactions, typing
5. Files and images
6. Clear chat, retention, notice, scheduled file sweep
7. Verify, then deploy: migration before web

**G. Verify**
- [ ] SQL test (rolled back): non-member sees nothing, admin can't write, no posting as someone else, owner/author delete rules, reply across boards rejected, rate limit, unread counts, only the owner can clear or change retention, expired messages and their files are queued for removal while newer ones stay.
- [ ] Two-user probe script: send/edit/delete/reaction/typing both ways, reconnect catch-up, removed member.
- [ ] Lint, tsc, build; existing SQL tests still pass.
- [ ] Manual (user): phone keyboard and button placement, two real accounts.

Risks: decisions get buried in chat instead of on cards (card chips help); files add to VPS disk and backup size (retention limits this only on boards that use it); cleared messages still exist in older backups; the floating button may still annoy phone users.

### Phase 8 — Drag to reorder checklist items — built + DEPLOYED 2026-12-23 from `feature/checklist-dnd` (rollback image on the VPS: `llotre-web:pre-checklist-dnd`)

Goal: reorder checklist items by dragging, like Trello, inside a checklist or into another checklist on the same card.

**Decisions (user, 2026-12-23)**
- Grab area: whole row, no visible grip (changed after play-test, 2026-12-23). Mouse: drag; touch: long press (250 ms).
- Scope: items only, within and between checklists of the same card. Not included: reordering whole checklists, moving items to another card (would leave `checklist_item_members.card_id` stale), dragging on the board tile (it only follows the new order).

**No migration.** `checklist_items.position` already holds fractional keys, the existing trigger accepts a `checklist_id` change within the board, and updates are already broadcast. Assignees and due date stay with the item.

**A. Data**
- [x] `persistChecklistItemMove(id, original)` in `lib/mutations/card.ts`, following `persistCardMove`: one update of `checklist_id` + `position`, rollback on error, no write if nothing changed.
- [x] During a drag, hold remote changes to the dragged item with `beginWrite` / `endWrite`, as the board does. If the item or its target checklist is deleted remotely mid-drag, end the drag quietly (written, not tested).

**B. Drag behaviour**
- [x] New `components/card/checklist-dnd.tsx`: one `DndContext` (with `id={useId()}`) around all checklists in `card-modal.tsx`, one `SortableContext` per checklist, and a drag preview.
- [x] Moving over another checklist makes room live. Empty checklists, and ones whose items are all hidden, accept drops.
- [x] Mouse: whole row, starts after 6 px so a click still edits. Checkbox, buttons, popovers and the text editor never start a drag; releasing a drag never opens the editor or follows a link.
- [ ] Touch: long press on the row; a swipe still scrolls the page and a tap still edits (built; only simulated touch tested, needs a real phone).
- [x] Keyboard: Tab to the item's handle (visible only while focused), Space to pick up, arrows to move, Space to drop.
- [x] Escape cancels the drag and must not also close the card (`Modal` listens for Escape on `window`).
- [x] Off while that item is being edited, and in read-only admin peek (admin peek not tested).

**C. "Hide checked items"**
- [x] Position is calculated against the full list, not just the visible rows: the item lands directly after the visible item above it, or directly before the one below it when dropped at the top. Hidden items keep their order.

**D. Build order** (branch `feature/checklist-dnd`)
1. Mutation
2. Dragging within one checklist (mouse, touch, keyboard)
3. Dragging between checklists, empty and hidden cases
4. Verify, then deploy: web only

**E. Verify**
- [x] Lint, tsc, build.
- [ ] Manual (user): reorder; move between checklists and into an empty one; order survives a reload; hide-checked on; Escape; click-to-edit, checkbox, links and popovers still work; phone scrolling and handle; a second browser sees the move live; assignees and due date are kept.

Risks: whole-row mouse dragging means item text can't be selected by dragging over it (open the editor to select); if two people move the same item, the last drop wins.

---

## 11. Open Questions / Risks

> ✅ 2026-12-21: all of these are now settled. Confirmed: 10 MB limit, invite-by-email without SMTP, preset backgrounds only, owner/editor roles only, last-write-wins text edits. Item 9 is still an ongoing risk to keep an eye on.

1. ~~**VPS RAM**~~ — **resolved: 8 GB**, plenty for the full self-hosted Supabase stack.
2. ~~**Dev Supabase**~~ — **resolved: Supabase CLI locally**, migrations pushed to self-hosted prod.
3. **Attachment size limit** — proposed 10 MB/file; confirm if you want bigger.
4. **Invitees who sign in with a different Google email** — invite is by email (lower-cased), matched when the profile becomes approved; no email delivery (no SMTP) → invitee just sees the board appear after approval. OK?
5. ~~**Due-date notifications**~~ — **resolved: `pg_cron`** inside Postgres.
8. **Concurrent text edits** — description/title are last-write-wins per field in v1 (no collaborative editing). OK?
9. **Supabase self-hosted version drift** — pin image tags in `supabase/docker` and keep the local CLI version close to them, so `broadcast_changes`, auth hooks and Realtime Authorization behave the same in dev and prod.
6. **Board backgrounds** — presets only in v1; user uploads planned in Phase 6 (decided 2026-12-22).
7. **Roles** — owner/editor only in v1 (viewer/member roles later) — OK?

---

## 12a. Local Dev Workflow (Windows laptop, 10.7 GB RAM)

- Docker Desktop (WSL2) runs the **Supabase CLI** stack: `npx supabase start` → API `http://127.0.0.1:54321`, Studio `:54323`, DB `:54322`. Unused services disabled in `supabase/config.jsonc` (storage, edge runtime, analytics, local SMTP) to save RAM. CLI: `web/node_modules/.bin/supabase` (run from repo root).
- Next.js runs natively: `cd web && npm run dev` → `http://localhost:3000`.
- `npx supabase db reset` = rebuild DB from migrations + `supabase/seed.sql`.
- Google OAuth dev redirect: `http://127.0.0.1:54321/auth/v1/callback`; client id/secret via `supabase/.env` (gitignored) referenced from `config.jsonc` as `env(...)`.
- Realtime test: two browsers (normal + incognito) with two Google accounts.
- Deploy: git push → SSH to VPS → `docker compose up -d --build`; migrations via `npx supabase db push --db-url postgres://...@localhost:<tunnel port>/postgres` over SSH tunnel.

## 12. Environment Variables (reference)

```
# web
NEXT_PUBLIC_SUPABASE_URL=https://proyek.bullsh.id
NEXT_PUBLIC_SUPABASE_ANON_KEY=<self-hosted anon key>
SUPABASE_SERVICE_ROLE_KEY=<server only>
ATTACHMENTS_DIR=/data/attachments
MAX_UPLOAD_BYTES=10485760

# supabase self-hosted (Kong/GoTrue)
SITE_URL=https://proyek.bullsh.id
API_EXTERNAL_URL=https://proyek.bullsh.id
ADMIN_EMAIL=<your google email>     # applied as: insert into app_private.settings values ('admin_email', '...')
GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_ENABLED=true
GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_URI=pg-functions://postgres/public/custom_access_token_hook
GOTRUE_EXTERNAL_GOOGLE_ENABLED=true
GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=...
GOTRUE_EXTERNAL_GOOGLE_SECRET=...
JWT_SECRET=... / ANON_KEY=... / SERVICE_ROLE_KEY=...
POSTGRES_PASSWORD=...
```
