---
title: Link issues
summary: Say that an issue is blocked by, blocks, duplicates or relates to another, and see blockers on the board.
for: Project Members and Admins of both issues. Viewers see links and change none.
also: link, relation, dependency, depends on, blocked, blocker, duplicate, related, relates to, issue links
---

# Link issues

A link says how two issues stand to each other: one waits for the other, repeats it, or is about the same thing. Links are on the issue page under **Linked issues**, and blockers also show on the board.

## The kinds of link

| From this issue        | It means                                                     |
| ---------------------- | ------------------------------------------------------------ |
| **is blocked by**      | This issue cannot go on until the other one is done.         |
| **blocks**             | The other issue waits for this one.                          |
| **relates to**         | The two are about the same thing.                            |
| **duplicates**         | This issue repeats the other one.                            |
| **is duplicated by**   | The other issue repeats this one.                            |

Two issues have at most one link between them. The other issue shows the link from its side: "blocks" there is "blocked by" here.

## Link an issue

1. On the issue page, beside **Linked issues**, click **Link an issue** (or press L).
2. Pick the kind, such as **is blocked by**.
3. Type a key such as `DSP-6` or a few words of the title.
4. Pick the issue, or press Enter for the one marked.

![Linked issues of DSP-12: Blocked by DSP-13, and the picker open under it with is blocked by chosen, "push" typed and DSP-6 found.](../images/links-picker.png)

The link shows at once in its group, and the field empties for the next one. **Done linking**, or Escape on an empty field, closes the picker. With text in the field, Escape empties it first.

You can also press ⌘K (Ctrl+K on Windows and Linux) on an issue and choose **Link DSP-12 to an issue…**.

## Read the links

![Linked issues of DSP-12: Blocked by, with DSP-13 Offline queue for proof of delivery in the driver app, assigned to Olek B.](../images/links-section.png)

Links are grouped by kind. **Blocked by** comes first, in red while one of its issues is still open. A blocker stops counting once it is done.

On the board, a card waiting for an open blocker says "Blocked by DSP-13" first. Click it to see its blockers. See [Work on the board](../views/work-on-the-board.md).

## Remove a link

Point at the linked issue and click **×** at the end of its row. wilco says "Removed the link to DSP-13." with **Undo**.

## You see → it means

| You see                                                                     | It means                                                                         |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| "Not linked: it would close a loop of blockers (DSP-12, DSP-13, DSP-12)."   | Blockers would wait for each other in a circle. Link them another way.           |
| "DSP-13 is already linked: blocked by."                                     | The two issues have a link. Remove it first to change its kind.                  |
| "You cannot change both of these issues."                                   | A link changes both issues, and you may change only one of them.                 |
| "There is no such issue, or you cannot see it."                             | Check the key. wilco never names an issue you cannot see.                        |

## Limits

- You can link issues of different projects when you may change both.
- An archived project's issues cannot be linked, and their links cannot be changed.
- Each link and each removal is kept in both issues' history.

## With an assistant

An assistant connected with **Read and change issues** links issues with `link_issues` and removes a link with `unlink_issues`. `get_issue` names an issue's links and its open blockers. Ask, for example: "Mark DSP-12 as blocked by DSP-13."

## Related

- [Work on the board](../views/work-on-the-board.md)
- [See who changed what](see-who-changed-what.md)
- [Undo a change](undo-a-change.md)
