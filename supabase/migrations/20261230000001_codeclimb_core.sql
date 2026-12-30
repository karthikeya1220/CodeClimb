-- ============================================================================
-- CodeClimb — Task 002 core schema
--
-- Tables: profiles, platform_accounts, user_goals.
-- Security: Row Level Security on every table, scoped to auth.uid() only.
-- Triggers: updated_at maintenance, auto-profile on signup, and a guard that
--           prevents any authenticated client from setting
--           verification_status = 'verified' (verification is a future
--           server-side concern; entering a username is NOT verification).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- profiles: one row per auth.users id, created automatically on signup.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 50),
  daily_goal integer not null default 3 check (daily_goal between 1 and 20),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'Public profile for each authenticated user. RLS: owner read/write only.';

-- ---------------------------------------------------------------------------
-- platform_accounts: linked coding-platform usernames (one per platform).
-- `verification_status` starts as 'unverified'; 'verified' is reserved for a
-- future server-side check and is blocked for clients by a trigger below.
-- ---------------------------------------------------------------------------
create table if not exists public.platform_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('leetcode', 'codeforces', 'codechef')),
  username text not null check (char_length(username) between 2 and 30),
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'verified', 'sync_error')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One linked account per user per platform (duplicate prevention).
  unique (user_id, platform)
);

comment on table public.platform_accounts is
  'Per-user linked platform usernames. RLS: owner read/write only.';

create index if not exists platform_accounts_user_id_idx
  on public.platform_accounts (user_id);

-- ---------------------------------------------------------------------------
-- user_goals: per-platform climb targets (milestones).
-- ---------------------------------------------------------------------------
create table if not exists public.user_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('leetcode', 'codeforces', 'codechef')),
  goal_type text not null check (goal_type in ('solved_count', 'rating', 'stars')),
  target_value integer not null check (target_value > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One goal per user per platform.
  unique (user_id, platform)
);

comment on table public.user_goals is
  'Per-user per-platform goal targets. RLS: owner read/write only.';

create index if not exists user_goals_user_id_idx
  on public.user_goals (user_id);

-- ---------------------------------------------------------------------------
-- updated_at maintenance (all three tables).
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists platform_accounts_set_updated_at on public.platform_accounts;
create trigger platform_accounts_set_updated_at
  before update on public.platform_accounts
  for each row execute function public.set_updated_at();

drop trigger if exists user_goals_set_updated_at on public.user_goals;
create trigger user_goals_set_updated_at
  before update on public.user_goals
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Auto-create a profile when a new auth user signs up.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, daily_goal, onboarding_completed)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      split_part(new.email, '@', 1)
    ),
    3,
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Guard: an authenticated client may NEVER set verification_status='verified'.
-- (Verification will be a server-side/platform check in a future task.)
-- ---------------------------------------------------------------------------
create or replace function public.block_client_verification()
returns trigger
language plpgsql
as $$
begin
  if new.verification_status = 'verified'
     and coalesce(old.verification_status, '') <> 'verified' then
    raise exception 'verification_status cannot be set to verified by a client'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists block_client_verification on public.platform_accounts;
create trigger block_client_verification
  before insert or update on public.platform_accounts
  for each row execute function public.block_client_verification();

-- ---------------------------------------------------------------------------
-- Row Level Security: every table, owner-only, using auth.uid().
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.platform_accounts enable row level security;
alter table public.user_goals enable row level security;

-- profiles -------------------------------------------------------------------
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles for delete
  using (auth.uid() = id);

-- platform_accounts ----------------------------------------------------------
drop policy if exists "platform_accounts_select_own" on public.platform_accounts;
create policy "platform_accounts_select_own"
  on public.platform_accounts for select
  using (auth.uid() = user_id);

drop policy if exists "platform_accounts_insert_own" on public.platform_accounts;
create policy "platform_accounts_insert_own"
  on public.platform_accounts for insert
  with check (auth.uid() = user_id);

drop policy if exists "platform_accounts_update_own" on public.platform_accounts;
create policy "platform_accounts_update_own"
  on public.platform_accounts for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "platform_accounts_delete_own" on public.platform_accounts;
create policy "platform_accounts_delete_own"
  on public.platform_accounts for delete
  using (auth.uid() = user_id);

-- user_goals -----------------------------------------------------------------
drop policy if exists "user_goals_select_own" on public.user_goals;
create policy "user_goals_select_own"
  on public.user_goals for select
  using (auth.uid() = user_id);

drop policy if exists "user_goals_insert_own" on public.user_goals;
create policy "user_goals_insert_own"
  on public.user_goals for insert
  with check (auth.uid() = user_id);

drop policy if exists "user_goals_update_own" on public.user_goals;
create policy "user_goals_update_own"
  on public.user_goals for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_goals_delete_own" on public.user_goals;
create policy "user_goals_delete_own"
  on public.user_goals for delete
  using (auth.uid() = user_id);
