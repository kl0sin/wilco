# wilco: a project opens on the view used last

Status: built on branch `feat/project-last-view` (2026-12-10).

## Why

Until now `/projects/:key` was the issue list, and every link to a project landed there. People work in different views: developers on Board, project managers on Backlog or Issues, business people on Ideas. Each of them had to click from Issues to their view every time. The owner chose (2026-12-10): "wilco pamięta", kept in the browser ("opcja w przeglądarce wydaje się być spoko"). Opening a project goes to the view this person used last in it, with nothing to set.

## The addresses

- Issues gets its own address, `/projects/:key/issues`, with the issue list's help page and title.
- The bare `/projects/:key` is a redirect only. It never draws a page. It goes to:
  - `/projects/:key/issues` with the query and fragment kept, when the address has a query or a fragment. That covers saved links and bookmarks of before, such as `/projects/DSP?type=Bug` or `?peek=DSP-4`.
  - Otherwise, the view this person used last in the project, when the project still has it. That is Backlog or Board, Releases for a delivery project only, and Ideas only while the project has its own live Ideas.
  - The sign-in page with `next=/projects/:key`, when nobody is signed in (a bookmark after the session ended), so signing in comes back to the project as a whole and its view. The redirect runs before the `signedIn` guard, so it asks the guard's own `signInFor`.
  - Otherwise `/projects/:key/issues`: on a first visit, with nothing stored, with blocked storage, for a project not in the person's list, or when the list cannot be read.
- It is the router's `redirectTo` function, so the whole thing is one navigation. The redirect is decided before any page loads, so Issues never flashes. No history entry is added, so Back after it goes where it went before.
- An explicit view address (`/projects/DSP/board`, `/projects/DSP/issues`) always opens that view.
- The function is in the switcher's lazy chunk (`shell/recent-projects.ts`, `projectHome`), so the project list's code stays out of the initial bundle.
- It needs the project list only when the person has a view other than Issues stored. A person who never left Issues waits for nothing.
- It takes the list already in memory, such as the one Projects read. Otherwise it waits for the request already on its way (`ProjectsStore.ensure` joins a load in flight) for at most 1.5 s, then opens Issues. A click from Projects never waits for a second request, and a hanging request never holds a cold tab for the API client's 10 s.

## What is remembered

- The views are Issues, Backlog, Board, Ideas (the project's own) and Releases (a release's page counts as Releases).
- Members, Settings and an issue page are not where one works, so visiting them changes nothing. Neither do the Ideas board's addresses or a project's own Ideas key (`/projects/DSPI/settings`).
- It is recorded by the project switcher, the part that already keeps recent projects, which is on every page, at 390 px too.
- A saved view open (`?view=`) counts as its page. Opening the project later opens the page without the view.

## Storage

- `localStorage`, one key per person: `wilco.project-views.<person id>`.
- The value is a list of `[project id, view]` pairs, newest first. It is keyed by id, not key, so a renamed key keeps its view.
- The list is capped at the 50 newest projects, so it never grows without end.
- Sign-out clears it with the recent issues and projects (`session.store.ts`). Unreadable data or blocked storage is ignored, and the project opens on Issues.

## Links

- A link to a project as a whole stays `/projects/:key` and gets the remembered view. These are the project list's rows, For you, a person's projects, the settings and issue breadcrumbs that name the project, a new project and the switcher's fallback.
- A link that means Issues points at `/projects/:key/issues`. These are:
  - the sidebar's and the command menu's Issues row, and a saved view of Issues;
  - the Issues crumb on an issue, and "Issues in …" on a missing issue;
  - the list after deleting an issue;
  - the command menu's New issue from Members or Settings, its "All matches", and its "Issues assigned to…";
  - the board's "All done" link and an epic's "The issue list has them all";
  - the Ideas board's plain list.
- The switcher keeps its rule: Issues, Backlog, Board, Members and Settings open the same view in the other project. Issues was added to that list, since the bare address no longer means Issues. From an issue page, Releases, Ideas or elsewhere, the other project opens on its own remembered view.

## Why the browser and not the server

- It needs no migration, no endpoint and no API change, and it works at once for every person.
- It is per device. The laptop and the phone may remember different views, and a new browser starts on Issues. For a view habit that is acceptable, and arguably right: a person may plan on a laptop and glance at the board on a phone.
- Upgrade path: a server copy later, a per-person table of project id to view written by the same recorder and read by the same `projectHome`, with `localStorage` kept as the fast first answer.
