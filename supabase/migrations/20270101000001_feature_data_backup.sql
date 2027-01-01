-- ============================================================================
-- CodeClimb — Cloud backup for local feature data (§5.2)
--
-- Feature data (SM-2 queue, focus sessions, checklist, snapshots, settings,
-- dismissals, problem notes, solved problems) stays in SQLite for offline use.
-- These tables let a signed-in user push a backup and restore it on another
-- device. Every table is owner-only through RLS: a client can read, insert,
-- update, and delete only rows whose user_id equals auth.uid().
--
-- All rows cascade-delete with auth.users, so delete_own_account() and
-- Supabase account deletion also remove cloud backups.
-- ============================================================================

create table if not exists public.upsolve_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  local_id bigint not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, local_id)
);

create table if not exists public.focus_sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  local_id bigint not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, local_id)
);

create table if not exists public.daily_checklist (
  user_id uuid not null references auth.users (id) on delete cascade,
  local_id bigint not null,
  payload jsonb not null,
  primary key (user_id, local_id)
);

create table if not exists public.progress_snapshots (
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null,
  snapshot_date text not null,
  payload jsonb not null,
  captured_at timestamptz not null,
  primary key (user_id, platform, snapshot_date)
);

create table if not exists public.user_settings (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table if not exists public.dismissed_recommendations (
  user_id uuid not null references auth.users (id) on delete cascade,
  rec_id text not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, rec_id)
);

create table if not exists public.problem_notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  problem_key text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, problem_key)
);

create table if not exists public.solved_problems (
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  payload jsonb not null,
  solved_at timestamptz not null,
  primary key (user_id, slug)
);

create table if not exists public.contest_preflight (
  user_id uuid not null references auth.users (id) on delete cascade,
  contest_id text not null,
  item_key text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, contest_id, item_key)
);

-- When the current backup was written. Lets the client warn before
-- overwriting a newer backup from another device (last-writer-wins guard).
create table if not exists public.backup_meta (
  user_id uuid primary key references auth.users (id) on delete cascade,
  backup_at timestamptz not null
);

alter table public.upsolve_items enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.daily_checklist enable row level security;
alter table public.progress_snapshots enable row level security;
alter table public.user_settings enable row level security;
alter table public.dismissed_recommendations enable row level security;
alter table public.problem_notes enable row level security;
alter table public.solved_problems enable row level security;
alter table public.contest_preflight enable row level security;
alter table public.backup_meta enable row level security;

-- Owner-only policies -------------------------------------------------------
drop policy if exists "upsolve_items_owner_all" on public.upsolve_items;
create policy "upsolve_items_owner_all"
  on public.upsolve_items for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "focus_sessions_owner_all" on public.focus_sessions;
create policy "focus_sessions_owner_all"
  on public.focus_sessions for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "daily_checklist_owner_all" on public.daily_checklist;
create policy "daily_checklist_owner_all"
  on public.daily_checklist for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "progress_snapshots_owner_all" on public.progress_snapshots;
create policy "progress_snapshots_owner_all"
  on public.progress_snapshots for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_owner_all" on public.user_settings;
create policy "user_settings_owner_all"
  on public.user_settings for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "dismissed_recommendations_owner_all" on public.dismissed_recommendations;
create policy "dismissed_recommendations_owner_all"
  on public.dismissed_recommendations for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "problem_notes_owner_all" on public.problem_notes;
create policy "problem_notes_owner_all"
  on public.problem_notes for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "solved_problems_owner_all" on public.solved_problems;
create policy "solved_problems_owner_all"
  on public.solved_problems for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "contest_preflight_owner_all" on public.contest_preflight;
create policy "contest_preflight_owner_all"
  on public.contest_preflight for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "backup_meta_owner_all" on public.backup_meta;
create policy "backup_meta_owner_all"
  on public.backup_meta for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Table privileges: authenticated only; anonymous callers have no access.
revoke all on table public.upsolve_items from public, anon;
revoke all on table public.focus_sessions from public, anon;
revoke all on table public.daily_checklist from public, anon;
revoke all on table public.progress_snapshots from public, anon;
revoke all on table public.user_settings from public, anon;
revoke all on table public.dismissed_recommendations from public, anon;
revoke all on table public.problem_notes from public, anon;
revoke all on table public.solved_problems from public, anon;
revoke all on table public.contest_preflight from public, anon;
revoke all on table public.backup_meta from public, anon;

grant select, insert, update, delete on table public.upsolve_items to authenticated;
grant select, insert, update, delete on table public.focus_sessions to authenticated;
grant select, insert, update, delete on table public.daily_checklist to authenticated;
grant select, insert, update, delete on table public.progress_snapshots to authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;
grant select, insert, update, delete on table public.dismissed_recommendations to authenticated;
grant select, insert, update, delete on table public.problem_notes to authenticated;
grant select, insert, update, delete on table public.solved_problems to authenticated;
grant select, insert, update, delete on table public.contest_preflight to authenticated;
grant select, insert, update, delete on table public.backup_meta to authenticated;
