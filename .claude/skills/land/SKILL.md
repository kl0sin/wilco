---
name: land
description: Use when a wilco branch is built, reviewed and fixed and should reach main, or when a delivery agent reports done, or a full CI is due.
---

# Land a branch on wilco's main

`main` moves only by fast-forward after the checks the change needs. That is the targeted set `scripts/land.sh` chooses; the full CI runs on its own, never for a single change.

## Steps

1. **The branch is committed.** In its worktree: `git status --short` is empty and `git log --oneline main..<branch>` shows the work. An agent's refused commit: commit its files by explicit path (`git add <paths>`, never `-A` on a tree you did not read), no trailer.
2. **It sits on main.** `git -C ../wilco-<name> rebase main`. On conflicts keep both sides' intent; a migration number taken on main moves to the next free number (rename the file, `index.ts`, `migrate.e2e-spec.ts`, `db.types.ts`).
3. **Check it out in the main tree.** `land.sh` works on the main tree's checked-out branch, not on a sibling worktree. The branch itself is checked out in its worktree, so take a new name:
   ```sh
   cd "$(git rev-parse --path-format=absolute --git-common-dir)/.." && git checkout -q -B int/<name> <branch-head-sha>
   ```
4. **See what it will run:** `zsh scripts/land.sh <name> --dry` (zsh, name first). It prints `runs: styleguide …; flows …; api e2e …`.
5. **Run it** in the background and wait for the notification:
   ```sh
   zsh scripts/land.sh <name> [--api "test/x.e2e-spec.ts …"] [flows/x.spec.ts …] [--look=issue,board]
   ```
   Options add to the automatic choice. It ends with `LANDED <sha>` (main moved, port 3000 rebuilt) or `STOPPED <step>` with the log path.
   Read its `docs to look at:` line (the guide pages and pictures that show what the branch changed, from `docs/guide/covers.json`): a screen change updates them in the same branch, or the ledger entry says why not.
6. **Report it** in a few lines: the sha, what ran, what did not, defaults taken.

## When the choice is "everything"

`--dry` printing `styleguide all` or `flows all` means the branch touches shared ground (test infrastructure, `ui/` atoms, `apps/api/src/issues/`). Whole runs belong to the full CI. If the branch's own agent already ran format, script tests, typechecks, lint, both unit suites, the touched styleguide category and the touched flows on this exact head, move main by hand and leave the rest to the next full CI:

```sh
git merge-base --is-ancestor main <sha> && git fetch -q . <sha>:main
```

Then rebuild port 3000 (CLAUDE.md, "Test stacks") and report what was not run.

## When it stops

| STOPPED | Do |
|---|---|
| `dirty tree` | Commit or remove what is there; never stash someone's work away silently. |
| `main is not under` | Rebase the branch on main (step 2). |
| `install` | `pnpm install --prefer-offline --frozen-lockfile` and read the error; a lockfile change belongs in the branch. |
| `quick` | Read the log; format with `pnpm exec prettier --write <files>`; fix types and lint at the cause. |
| `units`, `api`, `flows`, `look` | Read the failing test. If it fails on main too, it is not this branch's: note it. If it is a known flaky test, rerun that file once; a flaky test never blocks a landing but goes on the fix list. Otherwise fix at the cause on the branch, commit, rerun. |

## The full CI

On main, with nothing else running on the computer:

```sh
cd "$(git rev-parse --path-format=absolute --git-common-dir)/.." && git checkout -q -B int/ci main
python3 scripts/heavy.py --ci --log /tmp/wilco-ci-$(date +%F).log -- env WILCO_E2E_CHANNEL=chrome pnpm run ci
```

A red result is fixed first, before new work.
