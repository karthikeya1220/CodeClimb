-- ============================================================================
-- Minimal Supabase environment shim for running CodeClimb migrations and RLS
-- tests on plain PostgreSQL (local CI / dev machines).
--
-- On a real Supabase project every statement here is a guarded no-op: the
-- roles, `auth` schema, `auth.users` table and `auth.uid()` function already
-- exist. Never run this against a real project to "fix" anything — it only
-- fills in what plain Postgres lacks.
-- ============================================================================

-- --- roles ------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end $$;

-- --- auth schema ------------------------------------------------------------
create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Same contract as Supabase: uid comes from the JWT `sub` claim, and is NULL
-- for anonymous (claim-less) requests, which makes every `auth.uid() = ...`
-- policy evaluate to NULL → no rows.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub',
    ''
  )::uuid;
$$;

revoke all on function auth.uid() from public;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;

-- Minimal auth.sessions for the delete_own_account() fresh-sign-in check.
-- On a real Supabase project this table already exists (guarded no-op).
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- --- grants (RLS is the enforcement point, not grants) ----------------------
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public
  grant execute on functions to anon, authenticated, service_role;
