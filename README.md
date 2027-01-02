<div align="center">

<br />

<img src="assets/images/icon.png" alt="CodeClimb App Icon" width="108" height="108" />

# CodeClimb

### Climb LeetCode, calmly.

**An offline-first LeetCode companion designed for quiet consistency, spaced repetition, and deep focus.**

<br />

[![Release v1.0.0](https://img.shields.io/badge/release-v1.0.0-111111?style=for-the-badge)](https://github.com/karthikeya1220/CodeClimb/releases/tag/v1.0.0)
[![Android APK](https://img.shields.io/badge/Android-APK%20Download-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/karthikeya1220/CodeClimb/releases/download/v1.0.0/CodeClimb-v1.0.0.apk)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?style=for-the-badge&logo=expo&logoColor=white)](https://expo.dev/)
[![License: MIT](https://img.shields.io/badge/license-MIT-4B5563?style=for-the-badge)](LICENSE)
[![First Timers Only](https://img.shields.io/badge/first--timers--only-friendly-1D76DB?style=for-the-badge&logo=github&logoColor=white)](https://www.firsttimersonly.com/)

<br />

**[Download APK (v1.0.0)](https://github.com/karthikeya1220/CodeClimb/releases/tag/v1.0.0)** ·
**[Verify Checksum](https://github.com/karthikeya1220/CodeClimb/releases/download/v1.0.0/SHA256SUMS.txt)** ·
**[Privacy](PRIVACY.md)** ·
**[Build from Source](#local-setup)**

<br />

</div>

---

## Launch Film

> **20-second cinematic reveal** — kinetic typography, monolith goal card, Focus Mode, and SM-2 spaced repetition.

<p align="center">
  <img src="assets/demo/codeclimb-launch.gif" alt="CodeClimb hyper-cinematic launch film preview" width="840" />
</p>

<br />

## Showcase Frames

> **Note:** These stills are **Cinematic Video Showcase Frames** extracted directly from the launch film rendered above — not captured from a live Android device.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/demo/frames/01-brand-reveal.png" alt="CodeClimb brand reveal showcase frame" width="100%" />
      <br />
      <sub><strong>01 · Identity</strong> — Obsidian calm, zero clutter.</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/demo/frames/02-daily-rhythm.png" alt="Daily Goal, streak protection, and 14-day heatmap showcase frame" width="100%" />
      <br />
      <sub><strong>02 · Daily Rhythm</strong> — Protected streaks, goal rings, and 14-day heatmap.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/demo/frames/03-focus-sm2.png" alt="Focus Mode and SM-2 Queue showcase frame" width="100%" />
      <br />
      <sub><strong>03 · Deep Work</strong> — Focus timer, phase cues, and SM-2 recall queue.</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/demo/frames/04-finale.png" alt="CodeClimb offline-first finale showcase frame" width="100%" />
      <br />
      <sub><strong>04 · Open Source</strong> — Offline-first, private, and MIT-licensed.</sub>
    </td>
  </tr>
</table>

<br />

## Why CodeClimb

Most competitive-programming trackers feel like noisy spreadsheets built for panic. CodeClimb strips the workflow back to what actually compounds skill:

| Pillar               | What you get                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Daily Rhythm**     | Interactive 7-day calendar strip, daily goal bar, protected streaks (weekly rest day + earned freeze credits), rolling numeric metrics, focus distribution donut, and a 14-day activity heatmap. |
| **Calm Practice**    | A focused 3-mode workspace (`Today` · `Queue` · `Library`) with one hero recommendation, recent accepted submissions, scoped search, difficulty/topic filters, and a curated local problem set.  |
| **SM-2 Retention**   | Swipeable spaced-repetition upsolve queue — tap a due item to rate recall (`Again / Hard / Good / Easy`), swipe right to complete, swipe left to snooze `+1d`.                                   |
| **Focus Mode**       | Full-screen `25m / 45m / 90m` session timer with a circular SVG ring, phase cues (`Read → Approach → Code → Edge Cases`), lap logger (`Hint / WA / TLE`), and direct `+Upsolve` queueing.        |
| **Pattern Roadmap**  | Offline curated roadmap of **30 classic problems across 6 core patterns** built right into the app — zero network required.                                                                      |
| **Contests**         | Upcoming, ongoing, and past LeetCode contests converted to local time, live countdowns, ambient countdown glow, Pre-Flight ritual checklist, Post-Mortem queueing, and `24h / 1h / 15m` alerts.  |
| **Progress & Share** | Difficulty split donut, weekday and streak insights, touch-scrubbable rating trend chart (from 2+ rated snapshots), JSON backup export, and shareable **Obsidian / Ivory** PNG progress posters. |
| **Built for Night**  | Light, System, Dark, and **OLED Midnight** true-black themes with subtle haptic feedback and local SQLite v12 offline persistence.                                                               |

<br />

## Download & Install (Android)

The latest stable signed release is available directly from GitHub Releases:

- **Latest release:** [CodeClimb v1.0.0](https://github.com/karthikeya1220/CodeClimb/releases/tag/v1.0.0)
- **Package ID:** `com.codeclimb.app`
- **Version:** `1.0.0` (`versionCode: 1`)
- **APK SHA-256:** `8f93bf7956bb886be477060d097c53bcf752ec1c8280f5ba4684e189ac434012`

### Install Steps

1. Download **`CodeClimb-v1.0.0.apk`** from the [v1.0.0 release page](https://github.com/karthikeya1220/CodeClimb/releases/tag/v1.0.0).
2. Enable **Install unknown apps** for your browser or file manager when prompted by Android.
3. Install `com.codeclimb.app` and launch.
4. **Updating later:** Future releases built with the same EAS signing keystore, the same package ID, and a strictly higher `versionCode` upgrade cleanly in place while preserving your local SQLite data.

<br />

## Architecture & Tech Stack

```
Expo SDK 58 · Expo Router · TypeScript (strict)
├── State & Sync:    Zustand · TanStack Query · Expo SQLite (v12) · pending_ops queue
├── Backend:         Supabase Auth · Postgres Row Level Security (RLS)
├── Motion & Polish: Reanimated 4 · Gesture Handler · Haptics · SVG charts
├── Notifications:   expo-notifications (local-only, no push server)
└── Export:          react-native-view-shot · expo-sharing (PNG poster & JSON backup)
```

<br />

## Local Setup

### Prerequisites

- Node.js (LTS recommended) and npm
- [Expo CLI](https://docs.expo.dev/) (`npx expo`)
- A free [Supabase](https://supabase.com/) project for authentication and user-owned profile data
- An [EAS](https://docs.expo.dev/eas/) account (only required for cloud APK/AAB builds)

### 1. Clone & install

```bash
git clone https://github.com/karthikeya1220/CodeClimb.git
cd CodeClimb
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Fill in:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

> Never place a Supabase `service_role` key in `.env` or client code. All writes are authorized by Postgres Row Level Security (RLS).

### 3. Apply Supabase migrations

```bash
supabase link --project-ref <YOUR-PROJECT-REF>
supabase db push
```

Migrations in `supabase/migrations/`:

- `20261230000001_codeclimb_core.sql` — `profiles`, `platform_accounts`, `user_goals`, triggers, and owner-only RLS policies.
- `20261230000002_security_hardening.sql` — pinned `search_path`, revoked RPC execution on `handle_new_user()`, display-name fallback guard, and `(select auth.uid())` RLS initplans.

### 4. Start the app

```bash
npx expo start          # Metro dev server
npx expo start --android
npx expo start --ios
```

### 5. Build a manual Android APK (EAS)

CodeClimb includes a dedicated `release` profile in `eas.json` extending `production` with `android.buildType: "apk"`.

Configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in your EAS **production** environment, then run:

```bash
npx eas-cli@latest build --platform android --profile release
```

The existing `production` profile continues to produce an Android App Bundle (`.aab`).

### 6. Quality Checks

```bash
npx tsc --noEmit        # strict TypeScript
npx expo lint           # ESLint
npx prettier --check .  # formatting
npx jest                # unit tests
npx expo-doctor         # project / dependency health
```

<br />

## Known Limitations

Transparency matters more than hype:

- **Unofficial LeetCode GraphQL:** Profile stats, recent accepted submissions, and contest schedules are fetched directly from `https://leetcode.com/graphql`, which is undocumented and may change, rate-limit, or fail in browsers due to CORS. Run on Android or iOS for live sync.
- **Unverified account ownership:** Looking up a public LeetCode username does **not** prove account ownership. Linked accounts stay labeled **`Ownership unverified`**.
- **In-app account deletion is not implemented:** Users can sign out and disconnect their linked LeetCode username, but permanent in-app account deletion is not currently available.
- **Android notifications in Expo Go:** Local notification channel creation hits an internal Expo Go NPE on Android SDK 58; `ensureChannel()` catches this non-fatally so reminders remain usable, and full channel behavior requires a development or release build.
- **Cached public catalog:** The `Library` tab lists LeetCode's public problem set, cached locally in SQLite and refreshed weekly. Solved marks are recorded locally from recent accepted submissions (LeetCode's public feed does not expose full history).
- **Private links / failed attempts:** LeetCode's public feed does not expose private share links or full failed-attempt histories.

<br />

## Privacy & License

- **Privacy:** Read [PRIVACY.md](PRIVACY.md) for a source-verified breakdown of local storage vs. Supabase-synced data and external LeetCode requests.
- **Contributing:** Read [CONTRIBUTING.md](CONTRIBUTING.md) — star the repo, fork it, and open a PR from your fork. Please run `npx tsc --noEmit`, `npx expo lint`, `npx prettier --check .`, and `npx jest` before opening a PR.
- **License:** Released under the MIT License — see [LICENSE](LICENSE).

<br />

<div align="center">
  <sub>Built for developers who would rather solve one problem deeply than panic over ten.</sub>
</div>
