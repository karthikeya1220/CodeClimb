-- ============================================================================
-- CodeClimb — Task 002.1 security & performance hardening
--
-- Addresses live `supabase db advisors` findings:
--   1. Set immutable search_path on trigger functions.
--   2. Revoke public/anon/authenticated EXECUTE on SECURITY DEFINER trigger
--      function public.handle_new_user() so it cannot be called via PostgREST RPC.
--   3. Guard handle_new_user() fallback display_name to always be 2..50 chars.
--   4. Wrap auth.uid() in (select auth.uid()) in all RLS policies to avoid
--      per-row re-evaluation (auth_rls_initplan).
-- ============================================================================

-- 1. Pin search_path on trigger functions.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.block_client_verification()
returns trigger
language plpgsql
set search_path = ''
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

-- 2. Harden handle_new_user() and revoke RPC execution from API roles.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fallback_name text;
begin
  fallback_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(split_part(new.email, '@', 1)), ''),
    'Climber'
  );
  if char_length(fallback_name) < 2 then
    fallback_name := 'Climber';
  elsif char_length(fallback_name) > 50 then
    fallback_name := left(fallback_name, 50);
  end if;

  insert into public.profiles (id, display_name, daily_goal, onboarding_completed)
  values (new.id, fallback_name, 3, false)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 3. Optimize RLS policies with (select auth.uid()).
-- profiles -------------------------------------------------------------------
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles for delete
  using ((select auth.uid()) = id);

-- platform_accounts ----------------------------------------------------------
drop policy if exists "platform_accounts_select_own" on public.platform_accounts;
create policy "platform_accounts_select_own"
  on public.platform_accounts for select
  using ((select auth.uid()) = user_id);

drop policy if exists "platform_accounts_insert_own" on public.platform_accounts;
create policy "platform_accounts_insert_own"
  on public.platform_accounts for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "platform_accounts_update_own" on public.platform_accounts;
create policy "platform_accounts_update_own"
  on public.platform_accounts for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "platform_accounts_delete_own" on public.platform_accounts;
create policy "platform_accounts_delete_own"
  on public.platform_accounts for delete
  using ((select auth.uid()) = user_id);

-- user_goals -----------------------------------------------------------------
drop policy if exists "user_goals_select_own" on public.user_goals;
create policy "user_goals_select_own"
  on public.user_goals for select
  using ((select auth.uid()) = user_id);

drop policy if exists "user_goals_insert_own" on public.user_goals;
create policy "user_goals_insert_own"
  on public.user_goals for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_goals_update_own" on public.user_goals;
create policy "user_goals_update_own"
  on public.user_goals for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_goals_delete_own" on public.user_goals;
create policy "user_goals_delete_own"
  on public.user_goals for delete
  using ((select auth.uid()) = user_id);
