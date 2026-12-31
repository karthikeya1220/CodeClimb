# CodeClimb

An offline-first **LeetCode** companion for **Android** and **iOS** built with **Expo SDK 58**,
**Expo Router**, **TypeScript (strict)**, **Zustand**, **TanStack Query**, **Expo SQLite (v12)**,
**Supabase Auth + Postgres (RLS)**, and **expo-notifications** (local only).

- **Repository:** https://github.com/karthikeya1220/CodeClimb
- **Android package:** `com.codeclimb.app`
- **Version:** `1.0.0` (`versionCode: 1`)
- **License:** MIT (see [LICENSE](LICENSE))

## Launch Video

<p align="center">
  <img src="assets/demo/codeclimb-launch.gif" alt="CodeClimb Launch Video Preview" width="760" />
</p>

## Screenshots

> Screenshots will be added after capturing from a release device build.

| Welcome | Home  | Practice | Contests | Progress | Profile |
| ------- | ----- | -------- | -------- | -------- | ------- |
| _TBD_   | _TBD_ | _TBD_    | _TBD_    | _TBD_    | _TBD_   |

## Features

- **Welcome & Authentication:** Pre-login welcome showcase, email/password sign up and sign in,
  password reset, session restoration, and 3-step onboarding with LeetCode username linking.
- **Home Dashboard:** Interactive 7-day calendar strip with activity dots and streak protection
  markers (weekly rest day + earned freeze credits), daily goal bar, rolling numeric metrics,
  focus distribution donut, 14-day activity heatmap, next recommendation, revision nudge, live
  next-contest countdown with 1-tap alert toggle, recent accepted submissions, and a swipeable
  SQLite-backed daily checklist.
- **Practice Workspace (`Today` · `Queue` · `Library`):**
  - _Today:_ Single hero next-problem recommendation, secondary picks, and recent accepted strip.
  - _Queue:_ Swipeable SM-2 spaced-repetition upsolve queue (tap a due item to rate recall
    `Again / Hard / Good / Easy`, swipe right to complete, swipe left to snooze `+1d`).
  - _Library:_ Offline curated Pattern Roadmap (30 classic problems across 6 patterns), scoped
    search, difficulty filter, topic pills, and a clearly labeled curated local problem set.
- **Focus Mode:** Full-screen `25m / 45m / 90m` timer with circular SVG ring, phase cues
  (`Read → Approach → Code → Edge Cases`), attempt lap logger (`Hint / WA / TLE`), and local SQLite
  session saving (including direct `+Upsolve` queueing).
- **Contests & Local Reminders:** Upcoming/Ongoing/Past LeetCode contests with UTC-to-local
  times, live countdown, ambient countdown glow shift, persistent Pre-Flight ritual checklist,
  Post-Mortem upsolve queueing, and local-only reminders (`24h / 1h / 15m` before) with
  authoritative-response reconciliation.
- **Progress & Sharing:** Difficulty split donut, activity heatmap, streak and top weekday
  insights, interactive touch-scrubbable rating trend chart (from 2+ rated snapshots), daily
  SQLite `progress_snapshots`, JSON backup export via native share sheet, and a shareable
  **Obsidian / Ivory** PNG progress poster.
- **Profile & Appearance:** Unified hero card with live solved-milestone SVG ring, rolling metric
  strip, inline profile & milestone editor, Light / System / Dark theme switcher, **OLED Midnight**
  true-black sub-theme, weekly rest day selector, and opt-in smart daily practice nudge.
- **Offline-First Sync:** Profile, account links, and goals cache locally in SQLite with a
  persistent pending-operation queue and conflict-aware retry on reconnect.

## Prerequisites

- Node.js (LTS recommended) and npm
- [Expo CLI](https://docs.expo.dev/) (`npx expo`)
- A free [Supabase](https://supabase.com/) project for authentication and user-owned profile data
- An [EAS](https://docs.expo.dev/eas/) account (only required for cloud APK/AAB builds)

## Local Setup

### 1. Clone and install dependencies

```bash
git clone https://github.com/karthikeya1220/CodeClimb.git
cd CodeClimb
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your Supabase project URL and **publishable anon key**:

```bash
cp .env.example .env
```

Required variables:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

Never place a Supabase `service_role` key in `.env` or client code. All writes are authorized by
Postgres Row Level Security (RLS).

### 3. Apply Supabase migrations

```bash
supabase link --project-ref <YOUR-PROJECT-REF>
supabase db push
```

Migrations in `supabase/migrations/`:

- `20261230000001_codeclimb_core.sql` — `profiles`, `platform_accounts`, `user_goals`, triggers,
  and owner-only RLS policies.
- `20261230000002_security_hardening.sql` — pinned `search_path`, revoked RPC execution on
  `handle_new_user()`, display-name fallback guard, and `(select auth.uid())` RLS initplans.

### 4. Run locally

```bash
npx expo start          # Metro dev server
npx expo start --android
npx expo start --ios
```

## Building a Manual Android APK (EAS)

CodeClimb includes a dedicated `release` profile in `eas.json` that extends `production` and
outputs a signed Android APK (`android.buildType: "apk"`).

Before building, configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in your
EAS **production** environment variables.

```bash
npx eas-cli@latest build --platform android --profile release
```

The existing `production` profile continues to produce an Android App Bundle (`.aab`).

### Installing & Updating the APK

1. Download the signed `.apk` from the EAS build link (or GitHub Release asset).
2. Enable **Install unknown apps** for your browser or file manager on Android.
3. Install the APK (`com.codeclimb.app`).
4. **Future updates:** Always build updates with the same EAS signing keystore, the same package
   ID (`com.codeclimb.app`), and a strictly incremented `expo.android.versionCode` in `app.json`.
   Installing a higher `versionCode` signed by the same key upgrades in place and preserves local
   SQLite data.

## Quality Checks

```bash
npx tsc --noEmit        # strict TypeScript
npx expo lint           # ESLint
npx prettier --check .  # formatting
npx jest                # unit tests
npx expo-doctor         # project / dependency health
```

## Known Limitations

- **Unofficial LeetCode GraphQL:** Profile stats, recent accepted submissions, and contest
  schedules are fetched directly from `https://leetcode.com/graphql`, which is undocumented and
  may change, rate-limit, or fail in browsers due to CORS. Run on Android or iOS for live sync.
- **Unverified account ownership:** Looking up a public LeetCode username does **not** prove you
  own that account. Linked accounts remain labeled **`Ownership unverified`**.
- **In-app account deletion is not implemented:** Users can sign out and disconnect their linked
  LeetCode username, but permanent in-app account deletion is not currently available.
- **Android notifications in Expo Go:** Local notification channel creation hits an internal
  Expo Go NPE on Android SDK 58; `ensureChannel()` catches this non-fatally so reminders remain
  usable, and full channel behavior requires a development/release build.
- **Curated local catalog:** The `Library` catalog includes a clearly labeled local curated set
  that is not synced from LeetCode.
- **Private links / failed attempts:** LeetCode's public feed does not expose private share links
  or full failed-attempt histories.

## Privacy

See [PRIVACY.md](PRIVACY.md) for a source-verified breakdown of local storage vs. external data
flows.

## Contributing

Bug reports and pull requests are welcome on
[GitHub](https://github.com/karthikeya1220/CodeClimb). Please run `npx tsc --noEmit`,
`npx expo lint`, and `npx jest` before opening a PR.

## License

Released under the MIT License. See [LICENSE](LICENSE).
