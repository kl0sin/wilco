# Keep the documentation current: docs drift

Approved by the owner 2026-12-14 ("Tak, poproszę. Zróbmy narzędzie w tym kształcie."). A small change; this short design is the whole of it.

## Why

The owner: "dokumentacja zawsze musi być aktualna … zarówno zrzuty ekranu jak i opisy/przekierowania". A read-only audit of everything since v0.1.1 (`.superpowers/sdd/docs-pass/audit.md`, not in git) found 8 stale guide pictures, 3 missing, 16 CHANGELOG fixes, a sentence the app no longer says in three places, self-host pages contradicting sign-in by invitation, and links naming the place GitHub used to be connected. `scripts/guide.test.mjs` caught none of it: it checks that links, anchors and pictures exist, not that they still tell the truth, and it does not look at README, `docs/self-host/` or CHANGELOG at all.

## Goals

- A branch that changes a screen is told, when it lands, which guide pages and pictures show that screen, so the docs change in the same branch.
- Before a release (or on the owner's word) one command lists everything that drifted since the last tag.
- What can be checked exactly fails a test; what needs judgement is listed, not failed.

## Non-goals

- Pixel-diffing retaken screenshots against committed ones; retaking pictures stays a run of `e2e/guide/shots.mjs` and `e2e/readme/shots.mjs`.
- Judging whether a page explains a feature well, glossary entries, who-sees-what rows: the `docs-pass` skill's reading step.
- Blocking a landing on a drift warning.

## Approaches

- **A. A map plus a drift report, a skill and a landing warning (picked, the owner's "w tym kształcie").** Reuses `scripts/affected.mjs`'s longest-prefix map style and its `git diff` plumbing.
- B. Pixel-diff every picture on each landing: exact for pictures, blind to text, and a browser run per landing.
- C. A checklist in the land skill only: no tool, relies on memory, which is what failed.

## The design

1. **`docs/guide/covers.json`**, in the format of `apps/web/src/app/styleguide/covers.json` (longest key that starts a path decides): source paths (web folders, API folders, `packages/cli/`, `deploy/`) → the docs that show or describe them: guide pages (`admin/manage-people.md`), guide pictures (`images/people-list.png`), README pictures (`../readme/board-light.png`), self-host pages (`../self-host/sign-in.md`). A test in `scripts/guide.test.mjs` fails when a guide picture or README picture is named by no key, or when a folder under `apps/web/src/app/` that has a route with `data.help` maps to nothing.
2. **`scripts/affected.mjs`** prints a fourth line, `DOCS <doc ...>`, for the branch's changed files (empty when the branch already changes every doc it names). `scripts/land.sh` prints it as a warning ("docs to look at: …") and goes on.
3. **`scripts/docs-drift.mjs [since]`** (default: the latest tag) prints, each section a list:
   - **Pictures**: every picture whose mapped sources had a `feat`/`fix` commit after the picture's last commit, with that commit.
   - **Pages**: the same for guide and self-host pages.
   - **Words**: quoted sentences and bold UI words in `docs/guide/`, `docs/self-host/` and CHANGELOG [Unreleased] that match no `$localize`/`i18n` string of `apps/web/src` nor an API message, with `${…}`/ICU placeholders as wildcards; example lines ("Ask, for example") and code are skipped. A short `docs/guide/words-ok.txt` lists deliberate exceptions.
   - **Paths**: app paths in prose (`/projects/<key>/…`, `/settings/…`) that match no route of `app.routes.ts`.
   - **CHANGELOG**: every migration file added since the tag that [Unreleased] does not name; `feat`/`fix` commits after CHANGELOG.md's last change.
   - **Versions**: a version written in `docs/self-host/` that is not the latest tag.
   It exits 0 always; it is a report.
4. **Links**: `scripts/guide.test.mjs`'s link and anchor check also runs over `README.md`, `CHANGELOG.md` and `docs/self-host/*.md` (relative links only).
5. **Skill `.claude/skills/docs-pass/SKILL.md`**: when (before a release, after a large feature, on the owner's word), the steps (run `docs-drift`, fix pages, retake the named pictures with the shots scripts on a free slot with the demo seed, look at every retaken picture, run `guide.test.mjs` and `help.e2e-spec.ts`, land), and the reading checks no tool does (glossary, who-sees-what, limits sections, tool descriptions).
6. **The land skill** gains one line: read the DOCS line; a screen change updates its pages and pictures in the same branch, or says why not in the ledger.

## Left to the builder

The exact map contents (start from the audit's feature-to-doc lists), the word matcher's details, and the skip rules, as long as the report on today's main lists the audit's presence sentence and nothing like 150 false hits (aim: under 20 lines a reader can triage).
