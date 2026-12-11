---
title: Follow an idea to delivery
summary: Post status updates with a health, attach the epics and issues that build an idea, and read how much of that work is done.
for: People on the board post updates and attach work; attaching also needs the right to change that work. Everyone who reads the ideas reads all of it.
also: status update, health, on track, at risk, off track, progress, delivered by, delivers, roadmap, initiative, link idea to epic
---

# Follow an idea to delivery

An idea says how it is going in two ways: its **health**, which people on the board post as status updates, and its **delivery**, the share of the work that builds it that is done. Both show on the idea's row, on its page and in the briefing.

![The page of the idea Drivers can work a whole shift without signal: Being built, the pitch, Raised by Olek B., a bar with 22% done and 22% in progress, and the latest update, On track by Jan S., with Post an update.](../images/idea-page.png)

## Post a status update

A status update is the idea's health now, **On track**, **At risk** or **Off track**, and a sentence or two if there is something to say. The newest one is what the list shows.

1. On the Ideas list, click **Update** on the idea's row, or press U on a focused row. On the idea's page, click **Post an update**.
2. Pick the health.
3. Write what changed, or leave it empty to set only the health.
4. Press Enter, or click **Post**. Shift+Enter starts a new line; Esc cancels.

![An idea's row with the update open: On track, At risk and Off track, the field What changed? Or only a new health., Post and Cancel.](../images/idea-update-composer.png)

wilco says "Posted on “Drivers can work…”", or "Set to Off track on “…”" for a health alone, with **Undo**.

On the idea's page, **Status updates** lists every update, newest first, with "from At risk" where the health changed. Open an update's **⋯** menu to **Edit** your own sentence, **Copy link**, or **Delete…** your own. An Admin of the Ideas can delete anyone's update. The health of an update cannot be edited: post a new one. A deleted update leaves a line, such as "Olek B. deleted an update".

Nobody has to post on a schedule. With no update, an idea says **No update yet**.

## Attach the work that builds it

The work is the epics and issues of the delivery projects, such as Dispatch's epic **Billing export**.

1. Open the idea.
2. Under **Delivered by**, click **Attach an epic or issue** (or press A).
3. Type a key or a few words, and pick the epic or issue. Enter attaches it.

![Delivered by on an idea: two epics from Dispatch and Depot floor, each with its share done, and Attach an epic or issue.](../images/idea-delivered-by.png)

wilco says "DSP-30 now delivers this idea.", with **Undo**. The epic's or issue's page then shows "Delivers the idea" and the idea's title under its title.

To take work off, open its row's **⋯** menu on the idea and choose **Detach**.

The rules:

- A piece of work delivers at most one idea. If it already delivers another, wilco names that idea: detach it there first.
- An issue whose epic delivers another idea cannot be attached on its own.
- You need the right to change the epic or issue you attach.

## Read the delivery share

The bar counts every issue under the attached epics and every issue attached on its own, once each, in whichever project. An issue counts as done when it is in a done status. Percentages are rounded down, so 100% means everything is done.

| The idea shows          | It means                                                         |
| ----------------------- | ---------------------------------------------------------------- |
| Nothing attached yet    | It is being built, and no work is attached.                      |
| Not started             | Work is attached; none of it is in progress or done.             |
| Started                 | Some work is in progress, none done yet.                         |
| 37% done                | That share of the work is done.                                  |
| from 27% a week ago     | Of the work attached today, 27% was done a week ago.             |
| Delivered               | Every issue is done.                                             |

The idea's page also shows the share in progress, and the target date in words, such as "by the end of January, in two months".

If some of the work is in a private project you cannot open, the share still counts it. You see the titles of such epics without a link, and "and other work you cannot open" for issues.

## Move it on

When the work is out, move the idea to **Shipped** with the control above its title, and say what changed for customers. If the board decides against it, move it to **Not doing** and say why. See [Put in an idea](put-in-an-idea.md#the-stages).

## With an assistant

An assistant connected with **Read and change issues** can do this for you. Ask, for example:

- "Post an update on IDEA-3: at risk, signatures time out after twenty minutes without signal."
- "Attach Dispatch's epic DSP-30 to the idea IDEA-2."
- "How far is IDEA-3 delivered?"

The tools are `post_status_update`, `link_issues` with `delivers` or `delivered_by`, `get_issue` (an idea's health, share and work) and `list_ideas`.

## Related

- [Put in an idea](put-in-an-idea.md)
- [Read the briefing](read-the-briefing.md)
- [Group work into epics](../plan/group-work-into-epics.md)
- [Arrange the ideas list](arrange-the-ideas-list.md)
