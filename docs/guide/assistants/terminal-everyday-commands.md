---
title: Everyday commands in the terminal
summary: Every wilco command by what it is for, from issues, comments and files to sprints, releases, ideas and people.
for: Developers and anyone who works in a terminal. Changes need Read and change issues.
also: CLI, wilco issue, wilco issues, wilco release, wilco attachment, wilco sprint, wilco idea, command list, gh issue
---

# Everyday commands in the terminal

Commands come in groups, as `gh` has them: `wilco issue list`, `wilco release view`. `wilco help` lists them all, and `wilco issue --help` or `wilco issue list --help` says what one group or command takes. First [install wilco and sign in](use-wilco-from-the-terminal.md).

## Your issues

`wilco issue list` lists the open issues assigned to you, the most recently changed first. `wilco issues` is the same.

| To see                      | Add                                                          |
| --------------------------- | ------------------------------------------------------------ |
| One project                 | `--project DSP`                                              |
| One status, type or label   | `--status "In progress"`, `--type Bug`, `--label mobile`     |
| Someone else's, or nobody's | `--assignee "Maja W."`, `--assignee none`                    |
| Everyone's                  | `--assignee anyone`                                          |
| Done ones too, of anyone    | `--all`                                                      |
| Words in the title          | `--search "photo upload"`                                    |
| An epic, sprint or release  | `--epic DSP-29`; with `--project`, `--sprint current` or `--release next`        |
| Changed or done since a day | `--updated-since 2026-12-01`, `--resolved-since 2026-12-01`  |
| More than 25                | `--limit 100`                                                |

`wilco for-you` says what needs you, your work across projects and what is coming, as **For you** in the app does. `wilco board DSP` shows the board of the running sprint; `--all` shows every open issue.

## Read an issue

`wilco issue view DSP-12` (or `wilco issue DSP-12`) shows its fields, where it can move, its description as plain text and its three latest comments. Add `--comments` for every comment. `wilco issue history DSP-12` shows what changed on it. `wilco open DSP-12` opens it in your browser.

## Change issues

| To                         | Type                                                           |
| -------------------------- | -------------------------------------------------------------- |
| Create an issue            | `wilco issue create --project DSP --title "Map tiles stay blank"` |
| Take an issue and start it | `wilco issue start DSP-12`                                     |
| Move it                    | `wilco issue move DSP-12 "Code review"`                        |
| Close it with a resolution | `wilco issue move DSP-12 Closed --resolution Duplicate`        |
| Comment                    | `wilco issue comment DSP-12 "Fixed on staging."`               |
| Change fields              | `wilco issue edit DSP-12 --priority high --assignee Piotr`     |
| Add or take off a label    | `wilco issue edit DSP-12 --add-label offline --remove-label web` |
| Set a custom field         | `wilco issue edit DSP-12 --field Customer="Oakline Haulage"`   |
| Delete it                  | `wilco issue delete DSP-12`                                    |

The short forms `wilco create`, `edit`, `move`, `start` and `comment` do the same.

`issue create` also takes `--type`, `--assignee`, `--priority`, `--parent` (an epic's key), `--label` (more than once for more), `--size`, `--sprint` and `--field`. The description comes from `--body "…"`, from a file with `--body-file notes.md`, or from stdin with `--body-file -`. Without one, in a terminal, your editor opens (`$EDITOR`). `--assignee none` unassigns. `--field Name=` empties a field. A field with several options takes them with commas: `--field Areas="North, South"`.

Write `@` and a person's whole name or email address to mention them, as in `wilco issue comment DSP-12 "@Tom R. can you review?"`. When no one who can read the project has that name, or several people do, `wilco` says so and sends nothing; add `--as-text` to send the @ as plain text. In a script it sends the @ as plain text and says so.

On a customer's request, a comment from the terminal is an internal note: the customer does not see it. `wilco` says so ("Added an internal note on DSP-47. Lena P. (the customer) does not see it."). Write a reply to the customer in the app.

`issue start` assigns the issue to you and moves it to the first in-progress status. When a move is not allowed, `wilco` says where the issue can go.

`issue delete` asks you to type the key back. Only a project's Admins can delete its issues, and they restore one under **Settings › Deleted issues**, as in [Delete and restore an issue](../issues/delete-and-restore-an-issue.md).

## Comments and files

| To                              | Type                                                            |
| ------------------------------- | --------------------------------------------------------------- |
| Read one comment                | `wilco comment view ID`                                         |
| Change your comment             | `wilco comment edit ID "Better words"`                          |
| Delete your comment             | `wilco comment delete ID`                                       |
| See an issue's files            | `wilco attachment list DSP-12`                                  |
| Add a file                      | `wilco attachment add DSP-12 trace.csv`                         |
| Add it in a new comment         | `wilco attachment add DSP-12 trace.csv --to comment --comment "From a slow line."` |
| Download a file                 | `wilco attachment get ID`                                       |
| Remove a file, and put it back  | `wilco attachment delete ID`, then the `restore` it prints      |

`wilco issue view DSP-12 --comments --json` shows comment ids; `attachment list` shows file ids. `attachment get` saves under the file's own name in the current folder, or where `--output` says, and never writes over a file unless you add `--clobber`.

## Links and epics

| To                         | Type                                          |
| -------------------------- | --------------------------------------------- |
| Link two issues            | `wilco issue link DSP-12 blocked-by DSP-13`   |
| Remove the link            | `wilco issue unlink DSP-12 DSP-13`            |
| Put issues into an epic    | `wilco issue parent DSP-29 DSP-12 DSP-13`     |
| Take them out              | `wilco issue parent none DSP-12`              |

A link is `blocks`, `blocked-by`, `duplicates`, `duplicated-by`, `relates`, `delivers` or `delivered-by`.

## Sprints and releases

| To                                   | Type                                                        |
| ------------------------------------ | ----------------------------------------------------------- |
| Move issues to a sprint              | `wilco sprint move next DSP-12 DSP-13` (or `current`, `backlog`, a name) |
| See a project's releases             | `wilco release list DSP`                                    |
| See one, with its issues and notes   | `wilco release view DSP next`                               |
| Plan a release                       | `wilco release create DSP --name 1.4 --target 2027-01-15`   |
| Rename it or change its target       | `wilco release edit DSP 1.4 --target none`                  |
| Plan issues into it, or take them out | `wilco release set 1.4 DSP-12 DSP-13`, `wilco release set none DSP-12` |
| Write its notes                      | `wilco release notes DSP 1.4 --body-file notes.md`          |
| Answer the code's suggestions        | `wilco release suggestions DSP`, then `wilco release answer DSP-12 move` |
| Ship it                              | `wilco release ship DSP 1.4 --unfinished move`              |

`release ship` asks first. Its unfinished issues move to the next release with `--unfinished move`, or out of any with `--unfinished out`.

## Ideas, projects and people

| To                               | Type                                                         |
| -------------------------------- | ------------------------------------------------------------ |
| See the Ideas board              | `wilco idea list`, `--health at-risk`, `--owner me`, `--field "Area=Depot floor"` |
| A project's own ideas            | `wilco idea list --project DSP`                              |
| Post a status update on an idea  | `wilco idea update IDEA-3 at-risk "Waiting on the depot"`    |
| See your projects                | `wilco project list` (or `wilco projects`)                   |
| A project's statuses, fields and sprints (or "Sprints: off") | `wilco project view DSP`                                     |
| Find someone                     | `wilco user find maja`                                       |
| Search wilco's guide             | `wilco docs search "ship a release"`, then `wilco docs view PATH` |

## Related

- [Install wilco in the terminal and sign in](use-wilco-from-the-terminal.md)
- [Scripts and CI with the wilco command](terminal-scripts-and-ci.md)
- [Tools and prompts](tools-and-prompts.md): the tools the commands use.
