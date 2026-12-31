-- ============================================================================
-- CodeClimb Task 002 — migration + RLS isolation tests.
--
-- Executes against a real database (plain PostgreSQL with local-shim.sql, or
-- a real Supabase project where the shim is a no-op). Output is machine
-- readable: every assertion is a `label|value` line, expected failures print
-- their Postgres error text, and supabase/tests/run-local.sh greps them.
--
-- Users: 1111…1111 (alice), 2222…2222 (bob).
-- ============================================================================

-- ---------------------------------------------------------------- assertions
select 'T1_profiles_exists' as check,
       (to_regclass('public.profiles') is not null)::int as n;
select 'T2_platform_accounts_exists' as check,
       (to_regclass('public.platform_accounts') is not null)::int as n;
select 'T3_user_goals_exists' as check,
       (to_regclass('public.user_goals') is not null)::int as n;

select 'T4_rls_enabled_tables' as check, count(*)::int as n
  from pg_class c
  join pg_namespace ns on ns.oid = c.relnamespace
 where ns.nspname = 'public'
   and c.relname in ('profiles', 'platform_accounts', 'user_goals')
   and c.relrowsecurity;

select 'T5_policy_count' as check, count(*)::int as n
  from pg_policies where schemaname = 'public';

select 'T6_triggers' as check, count(*)::int as n
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace ns on ns.oid = c.relnamespace
 where not t.tgisinternal
   and ((ns.nspname = 'public' and t.tgname in
         ('profiles_set_updated_at', 'platform_accounts_set_updated_at',
          'user_goals_set_updated_at', 'block_client_verification'))
     or (ns.nspname = 'auth' and t.tgname = 'on_auth_user_created'));

select 'T7_indexes' as check, count(*)::int as n
  from pg_indexes
 where schemaname = 'public'
   and indexname in ('platform_accounts_user_id_idx', 'user_goals_user_id_idx');

select 'T8_unique_account_per_platform' as check, count(*)::int as n
  from pg_constraint
 where conrelid = 'public.platform_accounts'::regclass
   and contype = 'u'
   and conkey = array[
     (select attnum from pg_attribute where attrelid = 'public.platform_accounts'::regclass
        and attname = 'user_id'),
     (select attnum from pg_attribute where attrelid = 'public.platform_accounts'::regclass
        and attname = 'platform')
   ];

select 'T9_unique_goal_per_platform' as check, count(*)::int as n
  from pg_constraint
 where conrelid = 'public.user_goals'::regclass
   and contype = 'u'
   and conkey = array[
     (select attnum from pg_attribute where attrelid = 'public.user_goals'::regclass
        and attname = 'user_id'),
     (select attnum from pg_attribute where attrelid = 'public.user_goals'::regclass
        and attname = 'platform')
   ];

select 'T10_profiles_fk_to_auth_users' as check, count(*)::int as n
  from pg_constraint
 where conrelid = 'public.profiles'::regclass
   and confrelid = 'auth.users'::regclass
   and confdeltype = 'c'; -- on delete cascade

-- ------------------------------------------------------------------- signup
-- Inserting auth users fires on_auth_user_created → public.handle_new_user().
insert into auth.users (id, email, raw_user_meta_data)
values ('11111111-1111-1111-1111-111111111111', 'alice@example.com',
        '{"display_name":"Alice"}'),
       ('22222222-2222-2222-2222-222222222222', 'bob@example.com',
        '{"display_name":"Bob"}')
on conflict (id) do nothing;

select 'T11_signup_trigger_created_profiles' as check, count(*)::int as n
  from public.profiles;
select 'T12_signup_profile_display_name' as check, count(*)::int as n
  from public.profiles
 where id = '11111111-1111-1111-1111-111111111111' and display_name = 'Alice';

-- ------------------------------------------- alice: own data + cross-user denial
begin;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111"}';

select 'A1_sees_own_profile' as check, count(*)::int as n from public.profiles;
select 'A2_bob_profile_invisible' as check, count(*)::int as n
  from public.profiles where id = '22222222-2222-2222-2222-222222222222';

insert into public.platform_accounts (user_id, platform, username)
values ('11111111-1111-1111-1111-111111111111', 'leetcode', 'alice');

select 'A3_own_account_count' as check, count(*)::int as n
  from public.platform_accounts;

-- Cross-user INSERT must be rejected by RLS (with check).
savepoint x1;
insert into public.platform_accounts (user_id, platform, username)
values ('22222222-2222-2222-2222-222222222222', 'leetcode', 'evil');
rollback to savepoint x1;

-- Cross-user UPDATE / DELETE must affect zero rows (using clause).
with u as (
  update public.platform_accounts set username = 'hacked'
   where user_id = '22222222-2222-2222-2222-222222222222'
  returning 1
)
select 'A4_cross_user_update_rows' as check, count(*)::int as n from u;

with d as (
  delete from public.platform_accounts
   where user_id = '22222222-2222-2222-2222-222222222222'
  returning 1
)
select 'A5_cross_user_delete_rows' as check, count(*)::int as n from d;

with u as (
  update public.profiles set display_name = 'Hacked'
   where id = '22222222-2222-2222-2222-222222222222'
  returning 1
)
select 'A6_cross_user_profile_update_rows' as check, count(*)::int as n from u;

-- Alice cannot INSERT or DELETE Bob's profile.
savepoint x_a_prof_ins;
insert into public.profiles (id, display_name, daily_goal, onboarding_completed)
values ('22222222-2222-2222-2222-222222222222', 'EvilBob', 5, true);
rollback to savepoint x_a_prof_ins;

with d as (
  delete from public.profiles
   where id = '22222222-2222-2222-2222-222222222222'
  returning 1
)
select 'A8_cross_user_profile_delete_rows' as check, count(*)::int as n from d;

-- Alice's own goals row writes fine.
insert into public.user_goals (user_id, platform, goal_type, target_value)
values ('11111111-1111-1111-1111-111111111111', 'leetcode', 'solved_count', 500);
select 'A7_own_goal_count' as check, count(*)::int as n from public.user_goals;

-- Alice cannot INSERT a goal row for Bob.
savepoint x_a_goal_ins;
insert into public.user_goals (user_id, platform, goal_type, target_value)
values ('22222222-2222-2222-2222-222222222222', 'leetcode', 'solved_count', 999);
rollback to savepoint x_a_goal_ins;

-- Alice cannot UPDATE Bob's goal row.
with u as (
  update public.user_goals set target_value = 9999
   where user_id = '22222222-2222-2222-2222-222222222222'
  returning 1
)
select 'A9_cross_user_goal_update_rows' as check, count(*)::int as n from u;

commit;

-- ------------------------------------------------------------- bob: isolation
begin;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"22222222-2222-2222-2222-222222222222"}';

insert into public.platform_accounts (user_id, platform, username)
values ('22222222-2222-2222-2222-222222222222', 'codeforces', 'bob');

-- Bob now owns exactly one account; alice's rows stay invisible even though
-- she also owns exactly one.
select 'B1_sees_only_own_account' as check, count(*)::int as n
  from public.platform_accounts;
select 'B2_alice_account_invisible' as check, count(*)::int as n
  from public.platform_accounts
 where user_id = '11111111-1111-1111-1111-111111111111';
select 'B3_sees_only_own_goal' as check, count(*)::int as n from public.user_goals;
select 'B4_alice_profile_invisible' as check, count(*)::int as n
  from public.profiles
 where id = '11111111-1111-1111-1111-111111111111';

select 'B5_own_account_count' as check, count(*)::int as n
  from public.platform_accounts
 where user_id = '22222222-2222-2222-2222-222222222222'
   and platform = 'codeforces' and username = 'bob';

-- Bob deleting alice's rows affects nothing.
with d as (
  delete from public.user_goals
   where user_id = '11111111-1111-1111-1111-111111111111'
  returning 1
)
select 'B6_cross_user_goal_delete_rows' as check, count(*)::int as n from d;

-- Bob cannot INSERT or DELETE Alice's profile.
savepoint x_b_prof_ins;
insert into public.profiles (id, display_name, daily_goal, onboarding_completed)
values ('11111111-1111-1111-1111-111111111111', 'EvilAlice', 5, true);
rollback to savepoint x_b_prof_ins;

with d as (
  delete from public.profiles
   where id = '11111111-1111-1111-1111-111111111111'
  returning 1
)
select 'B7_cross_user_profile_delete_rows' as check, count(*)::int as n from d;

-- Bob cannot INSERT or UPDATE Alice's goal row.
savepoint x_b_goal_ins;
insert into public.user_goals (user_id, platform, goal_type, target_value)
values ('11111111-1111-1111-1111-111111111111', 'leetcode', 'solved_count', 1);
rollback to savepoint x_b_goal_ins;

with u as (
  update public.user_goals set target_value = 1
   where user_id = '11111111-1111-1111-1111-111111111111'
  returning 1
)
select 'B8_cross_user_goal_update_rows' as check, count(*)::int as n from u;

-- Bob's own goal INSERT/UPDATE still works cleanly.
insert into public.user_goals (user_id, platform, goal_type, target_value)
values ('22222222-2222-2222-2222-222222222222', 'leetcode', 'solved_count', 250);
update public.user_goals set target_value = 300
 where user_id = '22222222-2222-2222-2222-222222222222' and platform = 'leetcode';
select 'B9_own_goal_updated' as check, count(*)::int as n
  from public.user_goals
 where user_id = '22222222-2222-2222-2222-222222222222' and target_value = 300;

commit;

-- Verify Alice's records remain completely intact after Bob's blocked attempts.
select 'POST_alice_profile_intact' as check, count(*)::int as n
  from public.profiles
 where id = '11111111-1111-1111-1111-111111111111' and display_name = 'Alice';
select 'POST_alice_goal_intact' as check, count(*)::int as n
  from public.user_goals
 where user_id = '11111111-1111-1111-1111-111111111111' and target_value = 500;
select 'POST_bob_profile_intact' as check, count(*)::int as n
  from public.profiles
 where id = '22222222-2222-2222-2222-222222222222' and display_name = 'Bob';

-- --------------------------------- verification guard: clients can't self-verify
begin;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111"}';

savepoint v1;
update public.platform_accounts
   set verification_status = 'verified'
 where user_id = '11111111-1111-1111-1111-111111111111';
rollback to savepoint v1;

savepoint v2;
insert into public.platform_accounts (user_id, platform, username, verification_status)
values ('11111111-1111-1111-1111-111111111111', 'codechef', 'alicechef', 'verified');
rollback to savepoint v2;

-- 'sync_error' and 'unverified' remain client-settable.
insert into public.platform_accounts (user_id, platform, username, verification_status)
values ('11111111-1111-1111-1111-111111111111', 'codechef', 'alicechef', 'sync_error');
select 'V1_sync_error_allowed' as check, count(*)::int as n
  from public.platform_accounts
 where username = 'alicechef' and verification_status = 'sync_error';

-- Duplicate (user_id, platform) is rejected by the unique constraint.
savepoint u1;
insert into public.platform_accounts (user_id, platform, username)
values ('11111111-1111-1111-1111-111111111111', 'leetcode', 'alice2');
rollback to savepoint u1;

-- updated_at is maintained by trigger on a later transaction.
update public.platform_accounts
   set username = 'alice_renamed'
 where user_id = '11111111-1111-1111-1111-111111111111' and platform = 'leetcode';
select 'D1_updated_at_advanced' as check, count(*)::int as n
  from public.platform_accounts
 where user_id = '11111111-1111-1111-1111-111111111111'
   and platform = 'leetcode'
   and updated_at > created_at;

commit;

-- --------------------------------------------------- anonymous sees nothing
begin;
set local role authenticated;
set local request.jwt.claims = '';
select 'F1_anon_profiles' as check, count(*)::int as n from public.profiles;
select 'F2_anon_accounts' as check, count(*)::int as n from public.platform_accounts;
select 'F3_anon_goals' as check, count(*)::int as n from public.user_goals;
commit;

-- ----------------------------------------------------------- delete cascades
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select 'G1_cascade_profile_removed' as check, count(*)::int as n
  from public.profiles where id = '11111111-1111-1111-1111-111111111111';
select 'G2_cascade_accounts_removed' as check, count(*)::int as n
  from public.platform_accounts
 where user_id = '11111111-1111-1111-1111-111111111111';
select 'G3_cascade_goals_removed' as check, count(*)::int as n
  from public.user_goals where user_id = '11111111-1111-1111-1111-111111111111';
select 'G4_bob_data_survives' as check, count(*)::int as n
  from public.platform_accounts
 where user_id = '22222222-2222-2222-2222-222222222222';
