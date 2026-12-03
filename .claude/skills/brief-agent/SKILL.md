---
name: brief-agent
description: Use when dispatching a subagent or workflow agent to build, review or fix a wilco delivery, or to integrate branches, run tests or investigate a failure in the repo.
---

# Brief an agent on wilco

An agent knows only its brief and CLAUDE.md. A missing line in the brief costs hours: agents that ran whole suites beside each other, commits refused, flows written without a stack, turns ended while a test still ran. Write the brief as these parts, in this order.

## The brief

1. **Job, one paragraph.** What to build, review or fix, for which delivery, and why. Name the design and plan files (`docs/superpowers/specs/…`, `docs/superpowers/plans/…`) and the part of them that applies.
2. **Where.** The worktree's absolute path (a sibling of the main tree, `…/wilco-<name>`) and branch; "work ONLY there". The base sha. A test stack slot letter no other running job uses (`WILCO_E2E_SLOT=<letter>`) and a test database name of its own (`wilco_test_<name>`).
3. **Commits.** Quote the owner's commit authorisation verbatim (the line in `CLAUDE.local.md` of the main tree). Then: `git add` by explicit path and `git commit` on this branch only; never push, never touch main, never amend what is not yours, no `Co-Authored-By` and no mention of an assistant; subject at most 70 characters, body paragraphs on one line. If a commit is refused anyway: stage nothing, leave the tree, and return the intended message.
4. **Checks, by role.**
   - Builder: unit specs of what it changed, the API e2e specs it touches, its flow files once on its slot, one styleguide category if a look changed.
   - Reviewer: the same files plus probes and mutants of its own; it does not change the branch.
   - Fixer: test first (red), fix at the cause, rerun the files it touched.
   - Everyone: through the queue, `python3 scripts/heavy.py` (`--light` for single specs; on a branch older than the script, the main tree's copy), one run at a time; never a whole suite, the whole styleguide or the full CI; a background run is not finished until `--await` prints DONE.
5. **Bar.** What "done" means for this delivery, fixed before work starts: the cases that must pass, the owner's decisions it must keep. For a reviewer: severities (blocker, important, minor), and that minor points go on a list, not into another round.
6. **Limits.** Do not touch port 3000 or the database `wilco`; do not edit settings files; invented data only; leave the tree clean, the slot down and its database dropped.
7. **Return.** The branch head sha; what changed, by file; each check run with its result; what was not run; decisions taken where the design was silent; anything the owner should hear, in plain words.

## Workflow agents

In a Workflow script, put parts 2, 3, 4 and 6 in one shared string every agent's prompt starts with, so no role drops one. One build, one review, one fix per delivery; chain them in a `pipeline()` so nothing waits for the controller.

## Check before sending

- The slot letter and database name are not used by another running job (`git worktree list`, the ledger's tail).
- On a working day, only one lane builds until the hour the owner named.
- The brief names files, not "the usual places".
