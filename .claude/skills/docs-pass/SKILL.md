---
name: docs-pass
description: Use before a wilco release, after a large feature lands, or when the owner asks to bring the documentation up to date (the guide's pages and pictures, the README, docs/self-host and the CHANGELOG).
---

# Bring wilco's documentation up to date

The docs must always say what the app does today: its words, its pictures and its links. `scripts/docs-drift.mjs` lists what may have drifted since a release; a person reads the list, fixes what is real, and lands the fixes on a branch of their own. The design is `docs/superpowers/specs/2026-12-14-wilco-docs-drift-design.md`.

## Steps

1. **A branch.** `git worktree add ../wilco-docs-<date> -b docs/<date> main`; work only there.
2. **The list.** `node scripts/docs-drift.mjs [since]` (since: the latest tag). It always exits 0; it is a list to judge, not a verdict:
   - **Pictures and pages**, one line per `feat` commit that changed their sources (`docs/guide/covers.json`) after they last changed. Read the commit: if it changed what the picture shows at 1440 in light, or what the page says, retake or rewrite; a change that does not show there (motion, a transient tag, a phone width) needs nothing. The last line names docs only `fix` commits touched: look at them when the fix changed words or layout.
   - **Words**: quoted sentences and bold words the app's sources no longer contain. Find the app's words today (`grep` the web and API sources) and write those. An exception on purpose (another product's screen) goes in `docs/guide/words-ok.txt`, one line, with the reason in a comment above it.
   - **App paths**, **CHANGELOG** (a migration [Unreleased] does not name, `feat`/`fix` commits after its last change), **Versions** pinned in `docs/self-host` that are not the latest tag.
3. **Fix the pages.** The guide's page shape and rules are in `docs/superpowers/specs/2026-12-04-wilco-user-guide-design.md`; the data is the demo's (Dispatch, Depot floor, the Ideas board, Anna K. and the others at `example.com`).
4. **Retake the pictures** the list names, never on port 3000: a free slot's test stack (`git worktree list` and the ledger for letters in use), seeded as the header of `e2e/guide/shots.mjs` says (`e2e/demo-people.mjs`, then `scripts/demo-seed.mjs`), then `WILCO_URL=http://localhost:<port> node e2e/guide/shots.mjs <category ...>`. The README's pictures take a fresh seed of their own, never the guide's (its `board` is Anna's first look at the board, which the guide's board picture also needs): seed again, then `WILCO_URL=http://localhost:<port> node e2e/readme/shots.mjs board consent assistant`. `board` makes the rest of its state itself, and nothing in `docs/guide` is written. A shot that needs a new state changes its module in `e2e/guide/shots/`. A new picture gets a key in `docs/guide/covers.json`.
5. **Look at every retaken picture** (open it): it shows what its alt text and its page say, with nothing cut through. Update the alt text when the picture changed.
6. **Check.** `node --test scripts/guide.test.mjs` (front matter, links and anchors over the guide, README, CHANGELOG and docs/self-host, every picture in covers.json), then `apps/api/test/help.e2e-spec.ts` on a test database of your own (CLAUDE.md, "One API e2e spec"), since the app serves the guide. Run `node scripts/docs-drift.mjs` again: what is left is judged, not ignored.
7. **Land** it with the `land` skill.

## What no tool checks

Read these by hand on every pass, against the features since the last release:

- **The glossary** (`docs/guide/start/words-wilco-uses.md`): a new thing a person meets has its entry.
- **Who sees what** (`docs/guide/admin/who-sees-what.md`): a new action has its row for each role.
- **Limits**: each page's Limits section and `docs/self-host/known-limits.md` say where a new feature stops.
- **The audit log** (`docs/self-host/audit-log.md`): new audited actions are listed.
- **Assistants' tools**: the MCP tool descriptions (`apps/api/src/mcp/tools.ts`) and `docs/guide/assistants/tools-and-prompts.md` mention what each tool now returns.
- **Front matter** `for:` and `summary:` lines still agree with their page's body; search and `search_help` show them.

## Report

In a few lines: what was fixed and retaken, what the list named that was judged not stale and why, and what was not looked at.
