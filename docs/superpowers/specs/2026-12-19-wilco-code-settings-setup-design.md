# Settings › Code and environments, when nothing is set up

Approved by the owner on 2026-12-19 ("Mozemy budować tą wersję C po poprawkach"), after a prototype with three options and three independent reviews of the chosen one. The prototype is the reference for every look and word: `.superpowers/prototypes/code-settings/` (served from `.superpowers/prototypes/` on port 4400; option C, all its cases, and its notes on the index page). The reviews are in `.superpowers/sdd/code-settings/review-*.md`. This design amends `2026-12-02-wilco-code-and-releases-design.md` and `2026-12-11-wilco-code-rules-design.md` only where it says so.

## Why

A project that has not set up code shows a page that looks broken:
- "not connected" is said three times;
- two tall empty drawings fill the right column;
- one section has a card and the others do not;
- "What this changes" floats under a gap and describes things that cannot happen yet;
- there is no single next step.

With GitHub connected but no repository ticked, it is broken outright: "Add an environment" offers an empty Repository select, and the suggested rules can be turned on but hear nothing, because only ticked repositories link keys (`link-keys.ts`).

## Goals

- A project with nothing set up shows one obvious next step, and what it gets once set up.
- A set-up project looks as it does today.
- No dead ends: every person reads either what to do or who does it.
- Words are true. There is no backfill, so the page never promises code from before.

## Non-goals

- No change to how GitHub is connected, to the API's GitHub flow, or to rules and environments themselves.
- No health reading on the project tab.
- The Add an environment form's outline stays as it is.

## When the steps show

The tab shows **the steps** only while the project has no ticked repository, no environment and no rule, and only once both reads (the project's code settings and its rules) have answered. Until both answer, nothing is drawn: no heading, no aside, only a screen-reader line, "Loading the code settings…".

Every other case shows **the page as built**:
- every repository unticked while rules are still on;
- a lost installation, with rows dimmed;
- an archived project, read only, under its banner.

## The steps (left column)

Heading "GitHub", lead: "Two steps. From then on, issues show the code that names them." One card holds two steps in Organisation › GitHub's step look. Steps that are not current use `--text2`, as on the org page.

### Step 1, Connect GitHub

| State | Owner or Admin of the organisation | Anyone else |
|---|---|---|
| Not connected | Ink button "Connect GitHub" | "Ask Anna K." and "then come back here" |
| Created, not installed | "Install it on GitHub", using the read's `connection.app.installUrl` | "Anna K. has started; it is not installed yet." |
| Suspended | Today's suspension sentence; the step stays current | Same |
| Connected | A check, "Connected on dispatch-team.", and the "Organisation › GitHub" link | Same |

- "wilco never writes to GitHub" stays in every state.
- Who to ask comes from `GET /users`: organisation Owners and Admins who are not disabled. Name at most two; with more, add "or another organisation Admin".

### Step 2, Pick Dispatch's repositories

- The ticks, with "Everyone in Dispatch reads their commit messages, even without access to the repository."
- The app's save bar sits right under the ticks, inside the step.
- A repository another project uses shows "Added when you save · Also used by Depot floor".
- Today's "Find a repository" filter shows from nine repositories.
- A "Not listed?" line:
  - for an organisation Owner or Admin: "Not listed? Add it to the app on GitHub." as a link to GitHub;
  - for a project Admin: "Not listed? Ask Anna K. to add it to the app on GitHub."
- When the app reads no repository at all, the step says so, and who adds them.

### People who cannot act

A Member gets no current step and nothing to press. Step 1 reads "Not connected. Anna K. connects it." and step 2 reads "None yet. A Dispatch Admin picks them."

### Branch names

Branch names sits under the steps in the left column, where the page as built has it, with its "For example" line.

## The example (right column)

Heading "On an issue", lead "An example. The preview updates as you type." (General's words).

The card is drawn with the issue page's own Code rows, not a new part:
- Pull requests: "#128 DSP-221 Signature pad draws off-centre", the branch, "→ main", "merged";
- Commits by repository, with the branch's fold.

It has no tinted head, no environment row and no clock time. It is inert (no links, nothing to press) and has one label for screen readers. Both branch mentions follow the prefix as it is typed.

The space under the example before Save stays empty, as under General's "How others see it" (owner, 2026-12-19).

## Save that ends the steps

- The steps card becomes the GitHub card in the same place, and Branch names moves only by the card's change in height.
- The example gives way to Environments and Rules, and "What this changes" comes under the split.
- The save bar stays, with no toast, and says: "Saved. From now on, branches, pull requests and commits that name a Dispatch issue show on it." This needs one optional input on `save-bar.ts`.
- While suspended, it says only "Saved".
- Focus goes to those words.
- A Save refused because the repositories changed on GitHub (404 `gone`) says "Not saved. The repositories changed on GitHub; here they are again." and keeps the steps.

## The way back from GitHub

GitHub always returns to Organisation › GitHub. "Connect GitHub" and "Install it on GitHub" on the tab keep the project's key in this tab's `sessionStorage` and go on.

Once the app is installed, Organisation › GitHub shows an ink button that takes the focus and clears the key:
- "Next: pick Dispatch's repositories", back to the tab, with the focus on step 2's title;
- "Next: back to Dispatch's code settings", when the project already has ticks (an installation that was lost and is installed again).

Opened any other way, Organisation › GitHub shows no Next. After Create, focus goes to Install. The heading and step titles that take focus get `tabindex="-1"`.

## Fixes that hold in every state

- "Add an environment" and the suggested rules wait for a repository. With none ticked, they are not offered.
- Rules that are on while nothing is ticked show the line "They hear nothing until Dispatch has a repository."
- A Member never sees the big branch drawings. Each becomes one quiet line.
- A lost installation says "GitHub no longer lets wilco read dispatch-team. Nothing is heard until the app is installed again." instead of "GitHub is not connected yet." (owner, 2026-12-19).

## Left to the builder

- How to split the tab's template: one component for the steps, or a branch in `code-section`.
- The exact `sessionStorage` key name.
- The tests' shape.

## Not now

- The example's key DSP-221 may name a real issue in a big project. The prefix hint already uses it.
- Organisation › GitHub can say "refused" while the tab says Connected.
