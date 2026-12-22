# wilco: a project without sprints

Status: approved by the owner on 2026-12-21. He asked: "obecnie wszystko by default ma sprinty. Co jeżeli nie chcemy mieć sprintów? Raczej nie mamy takich opcji obecnie." ("today everything has sprints by default; what if we don't want sprints? We don't have such options now.") The controller proposed a project switch with the defaults below, and he answered "Brzmi dobrze, możemy działać." This is a small change: the proposal he approved, written down with the calls the controller made, so a builder can plan from it. The plan is `docs/superpowers/plans/2026-12-21-wilco-sprints-switch.md`.

## Intent and why

A team that works in a flow (support, operations, a small team, a Simple project) does not plan sprints, yet every project shows them:

- the Backlog's right column, **Sprints**, with "No sprint planned" and **Plan a sprint**, takes a third of the width, and the list's heading says "Not in a sprint, by epic";
- an issue's Details have a **Sprint** row that says "Backlog";
- Issues has a **Sprint** filter; New issue and the command menu offer sprints;
- MCP and the CLI carry sprint tools, fields and lines.

Only the board already hides its sprint switch in a project that has never had a sprint (`runsSprints`, flow scan 2026-12-18). A project should be able to say it does not use sprints, and then show none of this.

## Goals

1. **A project setting, Sprints, on or off.** In the project's Settings › General, under who sees it, a switch "Sprints" with one line: "Plan work in sprints on the backlog and the board." Changed by the project's Admins (as name and visibility), as a settings command with its own audit entry, shown in Settings › Changes like the others.
2. **Defaults.** A new project from **Software team**: on. From **Simple**: off. The template card on New project says which (Software team: "Sprints on the backlog and the board"; Simple: "No sprints: one backlog, one board"; exact words the builder's). **Ideas** never has sprints and shows no switch.
3. **Off means sprints show nowhere in the project:**
   - **Backlog**: no Sprints column; the list fills the sheet's width; its headings do not mention sprints ("By epic" and "One list" stay); every open issue of the project is in it, whatever sprint it was in.
   - **Board**: the Kanban scope, no sprint switch, every open issue, even when the project ran sprints before.
   - **Issue page, preview and the board's modal**: no Sprint row in Details.
   - **New issue**: no sprint choice. **Command menu**: no sprint commands.
   - **Issues**: no Sprint filter; an address or a saved view that carries one ignores it.
   - **Epics**: an epic's Details and the backlog's epic sections show no sprint.
   - **API**: the project's detail carries `sprints: boolean`; `PATCH /projects/:key` takes `sprints`. Every route that creates, changes, starts or ends a sprint or puts an issue in one answers 409 `sprints_off`: "Depot floor does not use sprints. A project Admin turns them on in Settings." Reordering the backlog still works.
   - **MCP**: issue texts and project reads leave the sprint out of an off project and say "Sprints: off" where the project's setup is read; `move_issues_to_sprint` and a sprint given to create or edit an issue refuse with the same sentence. "backlog" is not a sprint: `move_issues_to_sprint` with "backlog" (and `wilco sprint move backlog`) still reorders the one list, and `create_issue` and `search_issues` take it as before.
   - **CLI**: `wilco sprint move` passes that refusal on; `wilco project view` says sprints are off.
4. **Switching off hides, never deletes.** Issues keep the sprint they were in; ended sprints and planned ones stay stored; history entries about sprints stay as written. Switching on again brings everything back as it was.
5. **Switching off is refused while a sprint is running**: "End Sprint 14 first." (409 `sprint_running`). Planned sprints do not stop it; they are hidden with the rest. A sprint whose last day has passed but which no read has ended yet is ended at the switch, in the same transaction, as the first read would end it: `ended_at` set, its unfinished issues to the next sprint or the backlog, history written by the system (the controller's call in the minors round, 2026-12-22, recorded for the owner: see call 2).

## Non-goals

Deleting sprints. A Kanban mode with WIP limits or other new board rules. Moving issues out of sprints when switching. A per-person setting. Changing what the board does in a project with sprints on.

## Anti-goals

- A sprint word, part or empty state anywhere in a project with sprints off, except the history of what happened before.
- Data lost by switching off and on.
- A count or total anywhere (the owner's standing rule).

## Calls the controller made (not the owner's)

1. **Existing projects stay on.** The migration adds the column with `true`, so nothing changes for a team until an Admin switches it off. Ideas projects get `false`.
2. **Refuse only while a sprint runs.** Ending a sprint settles its issues and writes history, which a switch should not do quietly; planned sprints are only hidden. A sprint already past its last day is no longer running: the switch ends it as any read would, so it never stays open while hidden. Its unfinished issues go where that read would put them: into the next planned sprint if there is one (hidden while sprints are off), else the backlog. Recorded for the owner to confirm; the other way, always the backlog, would make the result depend on whether anyone read the sprints just before the switch.
3. **The switch sits in General**, beside who sees it, using the existing `Switch` part (`apps/web/src/app/ui/atoms/switch.ts`).
4. **The Backlog without its column fills the width** as the Issues list does (the use-the-width rule); no new look beyond that, so no prototype first. Screenshots at 1440, 1920 and 390 in light and dark go with the delivery.

## What is left to the builder

The exact words of the template cards and of the backlog headings; the migration's number (the next free one, `0044` today); where in the API the one check lives so that every sprint route, MCP tool and the CLI meet it (one guard in the planning service, not one per caller); the guide's and the CHANGELOG's words.

## Where it touches

- API: `apps/api/src/db/migrations/` (new `project.sprints`), `projects/project-settings.service.ts`, `projects/project.service.ts` (template default), `projects/project-detail.ts`, `issues/planning.service.ts` and `planning.controller.ts`, `issues/board.service.ts` (`runsSprints` false when off), `issues/issue.service.ts` (a sprint on create), `mcp/tools.ts`, `mcp/text.ts`, `views/views.service.ts`.
- Contracts: `packages/contracts/src/settings.ts` (`updateProjectSchema.sprints`), the project detail schema; rebuild contracts.
- Web: `settings/general-section.*`, `projects/templates.ts` and the New project form, `issues/backlog-page.*`, `backlog.store.ts`, `details-rail.*`, `filter-bar.ts`, `filter-choices.ts`, `new-issue-dialog.ts`, `issue-commands.ts`, `epic-section.ts`, `placement.ts`, `board-page.*`.
- CLI: `packages/cli/src/groups.ts` (`sprint move`, `project view`).
- Docs: the guide's create-a-project and sprint pages, the settings page, `assistants/tools-and-prompts.md`, the CLI pages, `CHANGELOG.md` [Unreleased] (the migration), screenshots the drift list names.
