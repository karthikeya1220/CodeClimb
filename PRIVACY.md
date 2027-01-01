# Privacy Policy — CodeClimb

_Last updated: 2026-12-31_

This document describes how CodeClimb handles data based strictly on the current source code in
https://github.com/karthikeya1220/CodeClimb.

## 1. Local-Only Data (Stored on Your Device)

The following data is stored locally in the app's **Expo SQLite** database (`codeclimb.db`) or
**AsyncStorage** and is **not** uploaded to CodeClimb servers:

- **App preferences (`settings`):** theme preference, OLED Midnight toggle, daily goal, reminder
  preferences, smart daily nudge setting, and optional weekly rest day.
- **Cached LeetCode data (`leetcode_cache`):** last fetched public profile, solved counts, contest
  rating/ranking, and recent accepted submissions.
- **Contest cache & local reminders (`contest_cache`, `contest_reminders`, `reminder_settings`):**
  cached LeetCode contest schedule, notification identifiers, lead times, and reminder settings.
- **Progress snapshots (`progress_snapshots`):** daily local solved/rating/difficulty snapshots.
- **Daily checklist (`daily_checklist`):** tasks you create and check off.
- **SM-2 upsolve queue & dismissed picks (`upsolve_items`, `dismissed_recommendations`):** problems
  you add, optional notes, review intervals, ease factors, and dismissed suggestion IDs.
- **Focus Mode logs (`focus_sessions`):** session title, target duration, elapsed time, lap count,
  and outcome.
- **Contest pre-flight state (`contest_preflight`):** checklist items toggled for upcoming contests.
- **Authentication session tokens (`AsyncStorage`):** persisted by `@supabase/supabase-js` for
  session restoration; tokens are **not** stored in SQLite.

### Offline Continuity Tables (Synced With Supabase)

The following SQLite tables are stored locally for offline continuity and synchronize with Supabase
when online:

- **Offline sync cache (`server_cache`):** cached copies of your Supabase profile, linked account,
  and goals.
- **Pending write queue (`pending_ops`):** profile, account, and goal edits queued while offline to
  be uploaded to Supabase when connectivity returns.

## 2. Data Sent to External Services

### Supabase (Authentication & User-Owned Backend)

When configured with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`, the app
communicates with the configured Supabase project for:

- **Authentication (`auth.users`):** email address and password during sign up, sign in, and
  password reset.
- **User profile (`public.profiles`):** display name, daily goal, and onboarding completion flag.
- **Linked LeetCode account (`public.platform_accounts`):** linked LeetCode username and
  `verification_status` (clients cannot set `verified`; the default is `unverified`).
- **Goals (`public.user_goals`):** solved-count milestone target.

Access to all three public tables is restricted to the authenticated owner via Postgres Row Level
Security (RLS).

- **Optional cloud backup (`upsolve_items`, `focus_sessions`, `daily_checklist`,
  `progress_snapshots`, `user_settings`, `dismissed_recommendations`, `problem_notes`,
  `solved_problems`):** when you tap **Account & security → Back up to cloud**, the app copies your
  local review queue, focus sessions with attempt laps, checklist, snapshots, settings, dismissals,
  problem notes, and solved-problem history to your Supabase account. Every backup table is
  owner-only through Row Level Security. Backup is opt-in; the local data stays on your device.

### LeetCode Public GraphQL

When you link and sync a LeetCode username or refresh contests, the device makes direct HTTPS
requests to `https://leetcode.com/graphql` to read **publicly available** profile stats, solved
counts, contest ranking, recent accepted submissions, and contest schedules.

CodeClimb **never** requests, collects, or stores LeetCode passwords, session cookies, or browser
tokens.

## 3. Sharing & Exports

Sharing is strictly **user-initiated**:

- **Progress poster (`Progress → Share`):** captures a local PNG image via `react-native-view-shot`
  and hands it to the device share sheet via `expo-sharing` (or plain text via `Share.share` on web
  or if image sharing is unavailable).
- **JSON export (`Progress → Export` or `Account & security → Export my data`):** passes a JSON
  copy of your current LeetCode stats, local daily snapshots, problem notes, and local-only data (review queue with
  SM-2 fields, daily checklist, focus sessions, dismissed recommendations, pre-flight checklist) to
  the native `Share.share` sheet.

## 4. Notifications

Contest reminders and smart daily nudges use **local device notifications only**
(`expo-notifications`). No push tokens, Firebase Cloud Messaging, or remote notification servers
are used.

## 5. Data Retention & Account Deletion

- Local SQLite data remains on your device until you clear app storage, disconnect your LeetCode
  username (which clears that user's LeetCode cache), or uninstall the app.
- Signing out clears in-memory user state and stops active sessions on the device.
- **Permanent account deletion:** open **Profile → Account & security → Delete account** and confirm
  with your password. This deletes your Supabase auth user and cascades to your profile, linked
  platform account, goals, and cloud backup rows. It also wipes all user-scoped local SQLite data
  on this device and cancels scheduled notifications.
- You can also sign out and disconnect your linked LeetCode username from **Profile → Workspace**
  (the linked `@username` row) without deleting the account.
