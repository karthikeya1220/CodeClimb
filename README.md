# CodeClimb

A dedicated, offline-first **LeetCode** companion for **Android** and **iOS** with a
light-first **Soft Modern Luxury** design.

Track solved counts (Easy / Medium / Hard), contest rating and ranking, daily practice goals,
streaks, upcoming LeetCode contests, local reminders, deterministic daily recommendations, and
historical progress snapshots.

Built with **Expo SDK 58**, **Expo Router**, **TypeScript (strict)**, **Zustand**,
**Expo SQLite (v9)**, **TanStack Query**, **Supabase Auth + Postgres (RLS)**, and
**expo-notifications** (local only).

## Features

- **Authentication & Onboarding:** Email/password auth, session restore, password reset,
  3-step onboarding flow, and LeetCode username linking with owner-only Supabase RLS.
- **LeetCode Integration:** Undocumented public GraphQL (`matchedUser`, `userContestRanking`,
  `recentAcSubmissionList`, `allContests`). Cached locally in SQLite for offline access.
- **Home Dashboard:** Today's practice ring, streak/weekly/rating summary, recommended next
  action, Easy/Medium/Hard breakdown, recent accepted submissions, next contest, and on-demand sync.
- **Practice & Recommendations:** Deterministic, offline, explainable recommendations grounded
  in synced LeetCode data (no AI; no fabricated topic tags or failed attempts), plus a clearly
  labeled sample problem catalog.
- **Contests & Local Reminders:** UTC-to-local LeetCode contest schedule, Upcoming/Ongoing/Past
  filters, shared 1s countdown clock, and local-only reminders (`24h`, `1h`, `15m` before) with
  OS reconciliation.
- **Progress & History:** Difficulty split, contest rating/ranking, 14-day local-calendar activity
  bar chart, streaks, daily SQLite `progress_snapshots`, and honest data limitation notes.

> Linking a LeetCode username does **not** prove account ownership; accounts remain
> **`Ownership unverified`** until a server-side challenge-response verification flow is added.

## Setup

### 1. Environment variables

Copy `.env.example` to `.env` and set only your Supabase project URL and **publishable anon key**:

```bash
cp .env.example .env
```

Never place a Supabase `service_role` key in `.env` or client code.

### 2. Install & apply database migrations

```bash
npm install
supabase link --project-ref <YOUR-PROJECT-REF>
supabase db push
```

Migrations live in `supabase/migrations/`:

- `20261230000001_codeclimb_core.sql` — `profiles`, `platform_accounts`, `user_goals`, triggers, and RLS.
- `20261230000002_security_hardening.sql` — immutable `search_path`, revoked RPC execution on `handle_new_user()`, display name guard, and `(select auth.uid())` policy initplans.

### 3. Run locally

```bash
npx expo start          # dev server (scan QR or press a/i)
npx expo start --android
npx expo start --ios
```

For full native local notification testing, use a development build instead of Expo Go:

```bash
npx eas-cli@latest build --profile development
npx eas-cli@latest build --profile preview
npx eas-cli@latest build --profile production
```

## Quality checks

```bash
npx tsc --noEmit        # strict TypeScript
npx expo lint           # ESLint
npx prettier --check .  # formatting
npx jest                # unit tests
npx expo-doctor         # project / dependency health
npx expo export --platform android --platform ios
```

## Project layout

```text
src/
  analytics/          pure LeetCode progress engine + daily SQLite snapshots
  app/                Expo Router routes
    (auth)/           login, register, reset-password
    (tabs)/           Home, Practice, Contests, Progress, Profile
    accounts.tsx      link/edit/disconnect LeetCode account
    onboarding.tsx    3-step LeetCode-only onboarding flow
  components/         reusable UI components, Soft Modern Luxury surfaces & LeetCode card
  constants/theme.ts  light-first Soft Modern Luxury design tokens
  db/                 SQLite open + forward-only migrations (v1–v9)
  fixtures/           clearly labeled sample fixtures
  lib/                Supabase client, validation, error mapping
  offline/            SQLite cache, pending queue, conflict-aware sync
  platforms/          LeetCode GraphQL adapter, contest normalization & local reminders
  recommendations/    deterministic LeetCode daily practice engine
  store/              Zustand stores (auth, data, settings, leetcode, contests, reminders)
supabase/
  migrations/         version-controlled Postgres migrations
  tests/              local PostgreSQL RLS isolation test suite
```
