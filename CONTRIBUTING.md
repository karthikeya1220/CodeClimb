# Contributing to CodeClimb

Thank you for your interest in contributing! CodeClimb is an offline-first LeetCode companion built for calm, consistent practice. Every contribution — a typo fix, a test, a bug fix, or a new feature — helps people climb a little higher.

Please read this guide fully before opening a pull request. It is short, and following it exactly keeps the review queue happy.

## Before anything else: two requirements

Every contributor who wants to raise a PR must:

1. **Star this repository.** Starring is required — it takes one click on the ⭐ button at the top of the repo page and tells maintainers and other contributors that CodeClimb is worth the attention.
2. **Fork this repository.** All work happens in **your fork**, never directly in `karthikeya1220/CodeClimb`. You do not have write access to the main repo, and that is by design.

Pull requests opened from a branch of the main repository (instead of a fork) will not be reviewed.

## 1. Find an issue

Open issues are labeled so you can quickly find work that matches your experience:

| Label                                                     | What it means                                                                                                                                       |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `good first issue`                                        | Small, well-scoped, ideal for your first PR to this project                                                                                         |
| `up-for-grabs`                                            | Available for anyone to pick up right now                                                                                                           |
| `first-timers-only`                                       | **Reserved for people who have never contributed to open source before.** If you have merged a PR before, please leave these for a true first-timer |
| `help wanted`                                             | The maintainer is actively looking for help on this one                                                                                             |
| `bug` / `enhancement` / `documentation` / `accessibility` | The kind of work involved                                                                                                                           |

Browse them here: [open issues](https://github.com/karthikeya1220/CodeClimb/issues).

**Claiming an issue:** comment on the issue to say you'd like to work on it before you start. One issue at a time per contributor. If an issue is already assigned or someone else is working on it, pick another — there will be more.

No suitable issue? [Open one](https://github.com/karthikeya1220/CodeClimb/issues/new) describing what you'd like to work on and wait for confirmation before investing significant time.

## 2. Set up your environment

**Prerequisites:** Node.js (LTS), npm, and a free [Supabase](https://supabase.com/) project for auth and profile data. Full details live in the [Local Setup](README.md#local-setup) section of the README.

```bash
# 1. Fork the repo on GitHub, then clone YOUR fork
git clone https://github.com/<your-username>/CodeClimb.git
cd CodeClimb

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
# Never commit .env or use a service_role key in client code — all writes are
# authorized by Postgres Row Level Security (RLS).

# 4. Apply Supabase migrations (once)
supabase link --project-ref <YOUR-PROJECT-REF>
supabase db push

# 5. Start the app
npx expo start
```

## 3. Create a branch

Branch off `master` (the default branch) with a conventional prefix:

```bash
git checkout master
git pull origin master
git checkout -b fix/short-description
```

Use `feat/`, `fix/`, `docs/`, `test/`, or `chore/` as the prefix, followed by a short, hyphenated summary.

## 4. Make your changes

- **TypeScript strict** — the project compiles with `strict` mode; no `any` unless you can justify it in the PR.
- **Follow existing patterns** — match the structure, naming, and style of the surrounding code before inventing a new one.
- **Mobile-first** — this is an Expo/React Native app; prefer cross-platform behavior and mind performance on low-end devices.
- **Tests are welcome** — if you are fixing a bug, add a regression test when the code under change is testable (see `src/**/*.test.ts` and `npx jest --coverage`).
- **Update docs** — if your change alters user-facing behavior, setup steps, or env vars, update `README.md` (and `PRIVACY.md` if it affects data storage).
- **Never commit secrets** — no `.env` files, keys, or tokens.

## 5. Run the quality gates

All four must pass before you push. CI runs the same checks on every PR, and a red pipeline will block the review:

```bash
npx tsc --noEmit        # strict TypeScript, must be error-free
npx expo lint           # ESLint, zero warnings introduced
npx prettier --check .  # formatting; run `npx prettier --write .` to fix
npx jest                # all tests must pass (151 tests, 27 suites)
```

Optionally, `npx expo-doctor` checks project/dependency health.

## 6. Commit

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
type(scope): short imperative summary
```

Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`, `perf`, `style`.

Examples from this repository's history:

```
feat: add catalog, widgets, background sync, cloud backup, notes, and account lifecycle for v1.0.0
fix(ci): track expo-env.d.ts so typecheck passes on clean checkouts
docs: add first-timers-only badge for First Timers Only participation
```

Keep commits focused: one logical change per commit.

## 7. Open a pull request

1. Push your branch **to your fork**:

   ```bash
   git push origin fix/short-description
   ```

2. Open a PR against `karthikeya1220/CodeClimb` → `master`. The compare URL will look like `https://github.com/karthikeya1220/CodeClimb/compare/master...<your-username>:CodeClimb:fix/short-description`.

3. Your PR description should include:

   - **What** changed and **why**
   - The issue it resolves (`Closes #123`)
   - How you tested it (commands run, device/emulator used)
   - Screenshots or a short recording for UI changes

4. Make sure the title follows the same conventional-commit style as your commits, and that **all CI checks are green**.

5. Respond to review feedback promptly. A maintainer will review, request changes if needed, and merge once everything looks good. Small PRs are reviewed fastest.

## Reporting bugs and requesting features

- **Bugs:** [open an issue](https://github.com/karthikeya1220/CodeClimb/issues/new?template=bug_report) with steps to reproduce, expected vs. actual behavior, your device/OS, and the app version if you have one. (Issue templates are on the roadmap — until then, a free-form issue is fine.)
- **Features:** open an issue describing the _problem_ first, then your idea for a solution. Discussion before code saves everyone time.
- **Privacy questions:** see [PRIVACY.md](PRIVACY.md) for exactly what is stored locally, what syncs to Supabase, and what is sent to LeetCode.

## Conduct

Be kind, patient, and constructive. CodeClimb explicitly welcomes first-time contributors — respect the `first-timers-only` reservation, assume good intent in reviews, and help others find their footing.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE) that covers this project.
