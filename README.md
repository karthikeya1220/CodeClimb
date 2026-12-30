# CodeClimb

A cross-platform competitive programming companion for Android and iOS. CodeClimb tracks
LeetCode, Codeforces and CodeChef progress through daily problem planning, contest tracking
and upsolving.

Built with Expo (SDK 58), Expo Router, TypeScript (strict), Zustand, Expo SQLite and
TanStack Query.

## Requirements

- Node.js 20+
- For iOS: Xcode + iOS Simulator
- For Android: Android SDK + emulator (or a device with USB debugging)

## Install

```bash
npm install
```

## Run

```bash
npx expo start          # dev server, then press a (Android) / i (iOS)
npx expo start --android
npx expo start --ios
```

Expo Go works for everything used in this milestone (`expo-sqlite`, `react-native-svg` are
bundled). If a later milestone adds a native module that is not part of Expo Go, switch to a
development build:

```bash
npx expo run:android
npx expo run:ios
```

## Quality checks

```bash
npx tsc --noEmit        # strict TypeScript
npx expo lint           # ESLint
npx prettier --check .  # formatting
npx expo-doctor         # project / dependency health
```

## Project layout

```
src/
  app/                  Expo Router routes (file-based)
    _layout.tsx         providers: theme, TanStack Query, SQLite
    (tabs)/             the five bottom tabs
  components/           reusable UI (ScreenContainer, StatCard, …)
  constants/theme.ts    dark-first design tokens
  data/                 integration points for future sources
  db/                   SQLite open + migrations + settings persistence
  fixtures/             sample data, clearly separated from production data
  hooks/                theme resolution
  store/                Zustand stores
  types.ts              shared domain types
```

## Data & storage

All data in this milestone is local:

- **SQLite** (`codeclimb.db`) stores app settings through a `settings` key/value table.
- **Fixtures** in `src/fixtures/` drive the initial screens. They are sample data only and
  are labelled as such.
- No backend, no third-party API and no platform credentials are used.

## Roadmap seams

- `src/data/contests.ts` — where the contest feed gets connected.
- `src/fixtures/*` → replace the matching `queryFn` with a repository reading real data.
- Platform account connections on the Profile screen are placeholders.
