# A project without sprints Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. On wilco the owner's rule is one builder, one review, one fix: one builder runs every task below in order.

**Goal:** A project switch, Sprints on or off; off hides every sprint part of the project in the web, the API, MCP and the CLI, and never deletes anything.

**Architecture:** A boolean column `project.sprints` (migration 0044), read in the project's detail and changed through the existing settings command (`PATCH /projects/:key`). One guard in `PlanningService` refuses every sprint write of an off project; the board's `runsSprints` is false when off; the web reads `project.sprints` and leaves sprint parts out.

**Tech Stack:** NestJS + Kysely (API), zod/mini (contracts), Angular 22 signals (web), the CLI in `packages/cli`, Playwright flows.

**Spec:** `docs/superpowers/specs/2026-12-21-wilco-sprints-switch-design.md`

## Global Constraints

- Defaults: a new project from Software team: on; from Simple: off; Ideas: off and no switch. Existing projects: on (the migration's default `true`; Ideas rows `false`).
- The switch: Settings › General, beside who sees it, label "Sprints", line "Plan work in sprints on the backlog and the board.", the existing `Switch` part (`apps/web/src/app/ui/atoms/switch.ts`). Project Admins only.
- Refusals: 409 `sprints_off` with "<Project name> does not use sprints. A project Admin turns them on in Settings."; 409 `sprint_running` with "End <Sprint name> first." when switching off while a sprint runs.
- Off hides, never deletes: issues keep `sprint_id`; sprints and history rows stay; on again shows everything as before.
- No count or total anywhere. Every visible string `$localize`/`i18n`, short and plain. No box in a box; use the width (the Backlog without its column fills the sheet as the Issues list does).
- Commits: subject at most 70 characters in the repo's style, body paragraphs on one line, no co-author line.

## Review Focus

1. A project that ran sprints and is switched off: the board shows every open issue (also those in a planned sprint), with no switch. Test in Task 2 (`board.service` case) and the flow in Task 3.
2. An issue sitting in a planned sprint of an off project still appears in the Backlog's list. Test in Task 3 (backlog store spec) and the flow.
3. MCP `create_issue` with `sprint` in an off project: refused before anything is created, or the issue is created and the answer says plainly it is not in a sprint; never a half-done silent success. Test in Task 2.
4. A saved view or an address with `sprint=` in an off project: the list ignores it instead of answering empty. Test in Task 2 (views) and Task 3 (filter bar).
5. Switching on again after planned sprints were hidden: the backlog shows them with their issues as before. Test in Task 1 (API) and the flow.

---

### Task 1: The setting

**Files:**
- Create: `apps/api/src/db/migrations/0044_project_sprints.ts`; `apps/api/test/sprints-switch.e2e-spec.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/db.types.ts` (regenerate with `pnpm --filter @wilco/api run db:types` against a migrated test database), `apps/api/test/migrate.e2e-spec.ts` (the last name and both lists), `packages/contracts/src/projects.ts` (`projectSchema.sprints: z.boolean()`), `packages/contracts/src/settings.ts` (`updateProjectSchema.sprints: z.optional(z.boolean())`), `apps/api/src/projects/project-settings.service.ts`, `apps/api/src/projects/project.service.ts` (template default), `apps/api/src/projects/project-detail.ts`, the audit action list for the new entry.

**Interfaces:**
- Produces: `Project.sprints: boolean` in every project read; `PATCH /api/v1/projects/:key` with `{ version, sprints }`; audit action `project_sprints_changed` with `details: { from: boolean, to: boolean }`; `settingsError.sprintRunning(name: string)`.

- [ ] **Step 1: Write the failing API e2e cases** in `test/sprints-switch.e2e-spec.ts`:
  - "a Software team project starts with sprints on, a Simple one off, Ideas off": create three projects, read each, expect `sprints` `true`, `false`, `false`.
  - "an Admin switches sprints off and on; each writes one entry": PATCH `sprints: false` then `true`; expect the reads and two `project_sprints_changed` entries in Settings › Changes' read.
  - "a Member cannot switch": 403 and nothing changes.
  - "switching off is refused while a sprint runs": start a sprint, PATCH `false`, expect 409 `sprint_running` and "End Sprint 1 first."
  - "planned sprints come back as they were": plan a sprint with two issues, switch off, switch on, expect the sprint list and its two issues unchanged.
- [ ] **Step 2: Run it** on your own test database (CLAUDE.md, "One API e2e spec"): expect FAIL (no `sprints`).
- [ ] **Step 3: Implement** the migration (`alter table project add column sprints boolean not null default true`, then `update project set sprints = false where kind = 'ideas'`), the contracts (rebuild them), the default by template on create (`simple` and `ideas` → false), the read, and `sprints` in `ProjectSettingsService.update` as its own entry like visibility, with the running-sprint refusal inside the same transaction.
- [ ] **Step 4: Run** the new spec and `test/migrate.e2e-spec.ts`: PASS.
- [ ] **Step 5: Commit** `feat(api): A project can switch its sprints off`.

### Task 2: Off means no sprints in the API, MCP and the CLI

**Files:**
- Modify: `apps/api/src/issues/planning.service.ts` (one guard in `inPlan` for sprint writes and in `place` when a sprint is named), `apps/api/src/issues/issue.service.ts` (a sprint on create), `apps/api/src/issues/board.service.ts` (`runsSprints: false` when off; the Kanban scope's issues are every open issue), `apps/api/src/views/views.service.ts` and the list filter (a sprint filter is ignored when off), `apps/api/src/mcp/tools.ts`, `apps/api/src/mcp/text.ts`, `packages/cli/src/groups.ts` (`project view`, `sprint move`).
- Test: `apps/api/test/sprints-switch.e2e-spec.ts` (more cases), the MCP specs that cover issue texts (`test/mcp-planning.e2e-spec.ts`, `test/mcp-read.e2e-spec.ts`), `packages/cli/src/*.spec.ts` for `project view`.

**Interfaces:**
- Consumes: `Project.sprints` (Task 1).
- Produces: `refuse.sprintsOff(projectName: string)` in `planning.service.ts` → 409 `sprints_off`.

- [ ] **Step 1: Write the failing cases:**
  - API: "an off project refuses sprint writes": create, change, start, end a sprint and `POST order` with a sprint number each answer 409 `sprints_off` with "Depot floor does not use sprints. A project Admin turns them on in Settings."; `POST order` without a sprint (reordering) still answers 200.
  - API: "an off project's board has no sprint scope": a project that ran a sprint, switched off: the board answers `runsSprints: false` and every open issue, also one in a planned sprint.
  - API: "a sprint filter is ignored in an off project": the issue list with `sprint=1` answers every matching open issue.
  - MCP: `move_issues_to_sprint` refuses with the sentence; `create_issue` with `sprint` refuses before creating; an issue's text and the project's setup leave the sprint out and say "Sprints: off".
  - CLI unit: `project view` of an off project prints "Sprints: off" and no sprint list.
- [ ] **Step 2: Run them**: FAIL.
- [ ] **Step 3: Implement** the guard once in the planning service (every caller routes through it), then the board, the list filter, MCP and the CLI.
- [ ] **Step 4: Run** the new and touched specs: PASS. Also `test/sprints.e2e-spec.ts`, `test/sprint-end.e2e-spec.ts`, `test/planning-leaks.e2e-spec.ts`, `test/board-read.e2e-spec.ts` and `test/mcp-planning.e2e-spec.ts` stay green.
- [ ] **Step 5: Commit** `feat(api): An off project refuses sprints everywhere`.

### Task 3: The web

**Files:**
- Modify: `apps/web/src/app/settings/general-section.{ts,html}`, `apps/web/src/app/projects/templates.ts` and the New project form, `apps/web/src/app/issues/backlog-page.{ts,html,css}`, `backlog.store.ts`, `details-rail.{ts,html}`, `filter-bar.ts`, `filter-choices.ts`, `new-issue-dialog.ts`, `issue-commands.ts`, `epic-section.ts`, `placement.ts`, `board-page.{ts,html}`, `apps/web/src/app/issues/testing.ts` (a project with `sprints`).
- Create: `e2e/flows/sprints-switch.spec.ts`.
- Test: the components' own `*.spec.ts` beside them.

**Interfaces:**
- Consumes: `Project.sprints`, the 409 `sprints_off` and `sprint_running` messages (shown as the app shows other settings refusals).

- [ ] **Step 1: Write the failing unit cases**, one per part: General shows the Sprints switch to an Admin and saves it, shows "End Sprint 14 first." on 409; Ideas shows no switch; the template cards say whether sprints come with them; the Backlog of an off project draws no Sprints column, no "Not in a sprint" words, and lists issues of planned sprints too; Details, New issue, the command menu, the filter bar and the epic section draw no sprint; the board draws no switch.
- [ ] **Step 2: Run** each spec (`cd apps/web && pnpm exec ng test --watch=false --include <spec>`): FAIL.
- [ ] **Step 3: Implement**, reading `project.sprints` from what each page already loads.
- [ ] **Step 4: Write the flow** `e2e/flows/sprints-switch.spec.ts` with a stamped project (`stampNow()`): an Admin switches sprints off in General; the Backlog has no Sprints column and fills the sheet (its list's right edge within 32 px of the header's right edge at 1440); an issue page has no Sprint row; Issues has no Sprint filter; the board has no switch; switching on brings the planned sprint back with its issues; switching off during a running sprint shows "End Sprint 1 first.".
- [ ] **Step 5: Run** the unit specs and the flow on your slot (`--project chromium chromium-shared`), then the flows `backlog.spec.ts`, `board.spec.ts`, `project-settings.spec.ts` (full file names) and `styleguide/settings/` and `styleguide/backlog/`: PASS. ui-check the Backlog and General at 1440, 1920 and 390, light and dark.
- [ ] **Step 6: Commit** `feat(web): A project without sprints shows none`.

### Task 4: Docs

**Files:**
- Modify: `docs/guide/admin/create-a-project.md` (each template says whether it brings sprints), `docs/guide/plan/plan-a-sprint.md` (sprints may be off; where to switch them on), the guide's project settings page, `docs/guide/assistants/tools-and-prompts.md`, the CLI page that lists `project view`, `CHANGELOG.md` [Unreleased] (the switch; migration `0044_project_sprints` adds `project.sprints`).

- [ ] **Step 1: Write the pages**, then run `node --test scripts/guide.test.mjs` and `test/help.e2e-spec.ts`: PASS. `node scripts/docs-drift.mjs` names nothing new from this branch.
- [ ] **Step 2: Commit** `docs: Sprints can be off in a project`.
