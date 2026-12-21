-- Explicit table grants for the API roles.
-- The Supabase CLI auto-grants new public tables to anon/authenticated/service_role, but the
-- self-hosted docker setup does not (volumes/db/privileges.sql revokes those defaults), so prod
-- had no SELECT/INSERT/... at all. This mirrors exactly what local had (minus TRUNCATE etc.).
-- Column-level UPDATE grants from 000002 are unchanged; RLS still decides which rows.

-- authenticated
grant select                         on public.activities        to authenticated;
grant select, delete                 on public.attachments       to authenticated;
grant select, insert, delete         on public.board_invites     to authenticated;
grant select, delete                 on public.board_members     to authenticated;
grant select                         on public.board_share_links to authenticated;
grant select, insert, update, delete on public.board_stars       to authenticated;
grant select, insert, delete         on public.boards            to authenticated;
grant select, insert, update, delete on public.card_labels       to authenticated;
grant select, insert, update, delete on public.card_members      to authenticated;
grant select, insert, update, delete on public.cards             to authenticated;
grant select, insert, update, delete on public.checklist_items   to authenticated;
grant select, insert, update, delete on public.checklists        to authenticated;
grant select, insert, delete         on public.comments          to authenticated;
grant select, insert, update, delete on public.labels            to authenticated;
grant select, insert, update, delete on public.lists             to authenticated;
grant select, delete                 on public.notifications     to authenticated;
grant select                         on public.profiles          to authenticated;

-- Never useful through the API.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- service_role (server-side admin paths: approvals, attachment inserts, file sweeps)
grant select, insert, update, delete on all tables in schema public to service_role;
