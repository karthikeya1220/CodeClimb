# CodeClimb

A cross-platform, offline-first competitive programming companion for **Android** and **iOS**
tracking **Codeforces**, **LeetCode**, and **CodeChef** progress, contests, local reminders,
deterministic daily practice recommendations, and skill analytics.

Built with **Expo SDK 58**, **Expo Router**, **TypeScript (strict)**, **Zustand**,
**Expo SQLite (v8)**, **TanStack Query**, **Supabase Auth + Postgres (RLS)**, and
**expo-notifications** (local only).

## Features

- **Authentication & Onboarding:** Email/password auth, session restore, password reset,
  onboarding flow, and platform account linking with owner-only Supabase RLS.
- **Platform Integrations:**
  - **Codeforces:** Official public API (`user.info`, `user.rating`, `user.status`, `contest.list`).
  - **LeetCode:** Undocumented public GraphQL (`matchedUser`, `userContestRanking`, `recentAcSubmissionList`, `allContests`).
  - **CodeChef:** Honest manual stats entry (no public unauthenticated JSON API) + undocumented public JSON contest list.
- **Unified Dashboard:** Separate per-platform ratings and solved counts, LeetCode difficulty breakdown, merged recent accepted activity with validated links, and data freshness indicators.
- **Contests & Local Reminders:** UTC-to-local schedule, platform/phase filters, shared 1s countdown clock, and local-only reminders (`24h`, `1h`, `15m` before) with OS reconciliation.
- **Daily Recommendations:** Deterministic, offline, explainable recommendations grounded in real synced data (no AI).
- **Skill Analytics & Snapshots:** Codeforces tag estimates (minimum evidence thresholds), platform-native difficulty bands, 14-day local-calendar activity chart, and daily SQLite snapshots.

> All manually linked platform accounts remain **`Ownership unverified`** until a server-side challenge-response verification flow is added.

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
npx jest                # 18 suites, 97 unit tests
npx expo-doctor         # project / dependency health
npx expo export --platform android --platform ios
```

## Project layout

```text
src/
  analytics/          pure skill analytics engine + daily SQLite snapshots
  app/                Expo Router routes
    (auth)/           login, register, reset-password
    (tabs)/           Home, Practice, Contests, Upsolve, Profile
    accounts.tsx      link/edit/disconnect platform accounts
    analytics.tsx     dedicated skill analytics screen
    onboarding.tsx    3-step onboarding flow
  components/         reusable UI components & platform cards
  constants/theme.ts  dark-first design tokens
  db/                 SQLite open + forward-only migrations (v1–v8)
  fixtures/           clearly labeled Task 001 sample fixtures
  lib/                Supabase client, validation, error mapping
  offline/            SQLite cache, pending queue, conflict-aware sync
  platforms/          independent Codeforces, LeetCode, CodeChef & contest adapters
  recommendations/    deterministic daily practice engine
  store/              Zustand stores
supabase/
  migrations/         version-controlled Postgres migrations
  tests/              local PostgreSQL RLS isolation test suite
```
