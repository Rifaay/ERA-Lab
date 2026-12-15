# Branching

`main` is the only long-lived branch and it deploys. Never commit to it directly.
Work on a short-lived branch off `main`, one task per branch, one PR per branch,
squash-merge, then delete the branch.

Name branches `<type>/<short-kebab-name>`:

| Prefix   | Use for                  | Example                      |
|----------|--------------------------|------------------------------|
| `feat/`  | new features             | `feat/coach-quick-notes`     |
| `ux/`    | UI / UX polish           | `ux/arabic-rtl-layout`       |
| `fix/`   | bug fixes                | `fix/logout-expired-session` |
| `chore/` | cleanup, deps, docs      | `chore/remove-reports`       |
| `db/`    | Supabase migrations      | `db/0021-warmup-ends`        |

Rules:
- Keep `db/` changes in their own PR so a migration never ships hidden in a UI change.
- Mixed change? Use the type of the main intent, or split it.
- Run `npm test` and `npm run build` before opening the PR.
