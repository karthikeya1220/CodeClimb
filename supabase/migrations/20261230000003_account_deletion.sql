-- ============================================================================
-- CodeClimb — Account lifecycle: self-service account deletion
--
-- Apple App Store and Google Play both require apps with accounts to let a
-- user delete their own account from inside the app. A client with the anon
-- key cannot delete an `auth.users` row, so deletion runs through this
-- SECURITY DEFINER function. It only ever deletes the caller's own row
-- (auth.uid()), and FK cascades remove profiles, platform_accounts, and
-- user_goals automatically.
--
-- Notes:
--  - Anonymous callers get no auth.uid(), so the function raises and cannot
--    be used to probe or delete anything. EXECUTE is granted to authenticated
--    only, and revoked from PUBLIC/anon.
--  - The password prompt is verified by the client before it calls this RPC,
--    which a stolen refresh token could skip. As defense in depth the RPC also
--    requires a session created within the last 5 minutes: password/OTP
--    sign-in creates a session row, while silent refreshes do not, so a
--    stolen long-lived token cannot delete the account on its own.
-- ============================================================================

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  fresh_sign_in boolean;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = 'insufficient_privilege';
  end if;

  select exists (
    select 1
      from auth.sessions
     where user_id = uid
       and created_at > now() - interval '5 minutes'
  ) into fresh_sign_in;

  if not fresh_sign_in then
    raise exception 'recent sign-in required to delete this account'
      using errcode = 'insufficient_privilege';
  end if;

  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
