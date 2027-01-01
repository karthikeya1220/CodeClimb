#!/usr/bin/env bash
# ============================================================================
# CodeClimb migration + RLS test runner for a LOCAL PostgreSQL instance.
#
#   supabase/tests/run-local.sh
#
# Creates a throwaway database, applies the Supabase auth shim, runs the real
# migration from supabase/migrations/, then executes the RLS isolation tests
# and greps every assertion.
#
# Requirements: psql/createdb/dropdb on PATH and a reachable local server
# (PSQL_HOST / PSQL_PORT / PSQL_USER override the defaults).
# ============================================================================
set -euo pipefail

cd "$(dirname "$0")"

DB="${CODECLIMB_TEST_DB:-codeclimb_rls_test}"
# Applied in order — the security-hardening migration must run too, or its
# pinned search_path, EXECUTE revocation and (select auth.uid()) policies
# would have no regression net.
MIGRATIONS=(
  "../migrations/20261230000001_codeclimb_core.sql"
  "../migrations/20261230000002_security_hardening.sql"
  "../migrations/20261230000003_account_deletion.sql"
  "../migrations/20270101000001_feature_data_backup.sql"
)
HOST="${PSQL_HOST:-/tmp}"
PORT="${PSQL_PORT:-5432}"
PSQL_USER_OPT=()
if [ -n "${PSQL_USER:-}" ]; then
  PSQL_USER_OPT=(-U "$PSQL_USER")
fi

# ${arr[@]+...} keeps `set -u` happy on bash 3.2 (macOS) with an empty array.
PSQL=(psql -X -h "$HOST" -p "$PORT" ${PSQL_USER_OPT[@]+"${PSQL_USER_OPT[@]}"} -d "$DB" -q -t -A)

echo "== preparing database: $DB"
dropdb -h "$HOST" -p "$PORT" ${PSQL_USER_OPT[@]+"${PSQL_USER_OPT[@]}"} --if-exists "$DB"
createdb -h "$HOST" -p "$PORT" ${PSQL_USER_OPT[@]+"${PSQL_USER_OPT[@]}"} "$DB"

echo "== applying local Supabase shim (no-op on a real project)"
"${PSQL[@]}" -v ON_ERROR_STOP=1 -f local-shim.sql

for MIGRATION in "${MIGRATIONS[@]}"; do
  echo "== applying migration: $MIGRATION"
  "${PSQL[@]}" -v ON_ERROR_STOP=1 -f "$MIGRATION"
done

echo "== running RLS isolation tests"
LOG="$(mktemp "${TMPDIR:-/tmp}/codeclimb-rls.XXXXXX")"
# ON_ERROR_STOP=0: expected-failure statements must not abort the run.
"${PSQL[@]}" -v ON_ERROR_STOP=0 -f rls_isolation_test.sql >"$LOG" 2>&1 || true
cat "$LOG"

# ------------------------------------------------------------------ checks
FAIL=0
pass() { printf 'PASS  %-40s = %s\n' "$1" "$2"; }
fail() { printf 'FAIL  %-40s   %s\n' "$1" "$2"; FAIL=1; }

expect_value() { # expect_value <label> <expected>
  local got
  got="$(grep -E "^$1\|" "$LOG" | head -1 | cut -d'|' -f2-)"
  if [ "$got" = "$2" ]; then pass "$1" "$2"; else fail "$1" "got '${got:-<missing>}', want '$2'"; fi
}

expect_error() { # expect_error <pattern> <min-count>
  local n
  n="$(grep -c -i -E "$1" "$LOG" || true)"
  if [ "$n" -ge "$2" ]; then pass "error: $1" "x$n"; else fail "error: $1" "found $n, want >= $2"; fi
}

echo
echo "== assertions"

# Schema
expect_value T1_profiles_exists 1
expect_value T2_platform_accounts_exists 1
expect_value T3_user_goals_exists 1
expect_value T4_rls_enabled_tables 13
expect_value T5_policy_count 22
expect_value T6_triggers 5
expect_value T7_indexes 2
expect_value T8_unique_account_per_platform 1
expect_value T9_unique_goal_per_platform 1
expect_value T10_profiles_fk_to_auth_users 1

# Signup trigger
expect_value T11_signup_trigger_created_profiles 2
expect_value T12_signup_profile_display_name 1

# Alice (user A)
expect_value A1_sees_own_profile 1
expect_value A2_bob_profile_invisible 0
expect_value A3_own_account_count 1
expect_value A4_cross_user_update_rows 0
expect_value A5_cross_user_delete_rows 0
expect_value A6_cross_user_profile_update_rows 0
expect_value A7_own_goal_count 1
expect_error 'violates row-level security policy' 1

# Bob (user B)
expect_value B1_sees_only_own_account 1
expect_value B2_alice_account_invisible 0
expect_value B3_sees_only_own_goal 0
expect_value B4_alice_profile_invisible 0
expect_value B5_own_account_count 1
expect_value B6_cross_user_goal_delete_rows 0

# Verification guard + constraints + triggers
expect_error 'verification_status cannot be set to verified by a client' 2
expect_value V1_sync_error_allowed 1
expect_error 'duplicate key value violates unique constraint' 1
expect_value D1_updated_at_advanced 1

# Anonymous (no JWT claims)
expect_value F1_anon_profiles 0
expect_value F2_anon_accounts 0
expect_value F3_anon_goals 0

# anon role: zero privileges on backup tables, no EXECUTE on the RPC
expect_error 'permission denied for table upsolve_items' 1
expect_error 'permission denied for function delete_own_account' 1

# Backup tables: owner-only behavioural proof
expect_value K4_bob_seed_visible_to_bob 1
expect_value K1_own_backup_row_visible 1
expect_error 'violates row-level security policy for table "?upsolve_items' 1
expect_value K2_cross_user_backup_delete_rows 0
expect_value K3_own_preflight_row 1

# Cascade delete
expect_value G1_cascade_profile_removed 0
expect_value G2_cascade_accounts_removed 0
expect_value G3_cascade_goals_removed 0
expect_value G4_bob_data_survives 1
expect_value G5_cascade_upsolve_removed 0
expect_value G6_cascade_preflight_removed 0
expect_value G7_cascade_settings_removed 0
expect_value G8_cascade_backup_meta_removed 0

# Self-service account deletion (delete_own_account RPC)
expect_error 'not authenticated' 1
expect_error 'recent sign-in required' 1
expect_value H0_account_survives_stale_session 1
expect_value H1_delete_own_account_ran 1
expect_value H2_deleted_auth_user_removed 0
expect_value H3_deleted_profile_removed 0
expect_value H4_deleted_accounts_removed 0
expect_value H5_deleted_goals_removed 0
expect_value H6_deleted_backup_rows_removed 0

# No unexpected statement failures (only the ones we deliberately triggered:
# 6 cross-user RLS insert denials, 2 verification-guard denials, 1 duplicate
# key, 1 claim-less delete_own_account denial, 1 stale-session deletion
# denial, 1 anon table read, 1 anon RPC execute). psql prefixes errors with
# the file/line, so match anywhere in the line.
ERRORS="$(grep -c -E 'ERROR:' "$LOG" || true)"
if [ "$ERRORS" -eq 13 ]; then
  pass "unexpected_error_count" "13 (expected)"
else
  fail "unexpected_error_count" "got $ERRORS, want exactly 13"
fi

echo
if [ "$FAIL" -eq 0 ]; then
  echo "ALL MIGRATION + RLS TESTS PASSED (local PostgreSQL $(psql -V | awk '{print $3}'))"
else
  echo "FAILURES DETECTED — see above"
  exit 1
fi
