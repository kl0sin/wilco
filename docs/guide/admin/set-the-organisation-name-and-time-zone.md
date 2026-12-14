---
title: Set the organisation's name and time zone
summary: Name your organisation, choose the time zone wilco counts days in, and see when a newer wilco is out.
for: Organisation Owners change the name and time zone. Owners and Admins also see the wilco version.
also: organisation settings, company name, timezone, time zone, today, midnight, workspace settings, update, upgrade, new version
---

# Set the organisation's name and time zone

The organisation's time zone decides when a day ends in wilco: what "today" is on every board and backlog, how days in a status are counted, and which day the **Resolved since** filter starts from. Set it to where most of your team works.

Only Owners change these settings. Others read "Only an Owner can change the name and time zone."

1. Open **Organisation** in the sidebar, under **Workspace**. **General** opens.
2. Change the **Name** if you need to.
3. Open **Time zone** and pick one. Type a city, a region or an offset such as +5:30 to find it. Each zone shows its offset and the time there now. **Use your time zone**, under it, picks the zone of your computer.
4. Read **Before you save**: it says how the change moves the end of the day, and whether "today" becomes another day.
5. Click **Save** in the bar at the foot.

![Organisation settings: General with the Name Saltmarsh Haulage, the Time zone UTC with its offset and time, the sentence that says the day it is in the organisation, and Use your time zone; beside it wilco version, "This is wilco 0.1.1, the newest." and when it was checked.](../images/org-general.png)

wilco says "Saved" and the line under **Time zone** says what today is in the organisation.

## What changes, and what does not

| Changes at once, in every project                              | Stays as it is                |
| -------------------------------------------------------------- | ----------------------------- |
| When a day ends, and so what "today" is on boards and backlogs | The dates of sprints          |
| Days in a status, as cards count them                          | The time of every past change |
| Which days the **Resolved since** filter counts                |                               |

## See when a newer wilco is out

In **General**, Owners and Admins see **wilco version**. It says which wilco this is, such as "This is wilco 0.1.1, the newest.", and when it last checked, such as "Checked today at 09:12". Until a check has answered, or when the check is off, it says only "This is wilco 0.1.1." and no time. A build of your own, made without a version, says "This is a development build of wilco." and never checks.

wilco asks GitHub once a day whether a newer release is out. When one is, Owners and Admins see a quiet line in the sidebar, above **Help**, such as **wilco 0.1.2 is out**. It leads to **wilco version**, which says what to do:

- **A patch**, such as 0.1.2 on 0.1.1: the two commands to run in the install's folder, with **What changed** and **Back up first**. An install pinned to a full version, such as 0.1.1, is first told to change the image tag from 0.1.1 to 0.1.2; when wilco cannot tell (an install made from 0.1.0's files), it says to change a full version first, in case.
- **A new line**, such as 0.2.0 on 0.1.1: change the image tag from 0.1 to 0.2 (from 0.1.1 to 0.2.0 on a pinned install), then pull and start. **Read what to do first** opens the release's notes.

A patch comes first: on 0.1.1 you hear of 0.1.2 even when 0.2.0 is out.

wilco never updates itself: whoever runs your wilco runs these steps. They can also turn the check off. Members see neither the line nor the section.

## Limits

- One time zone for the whole organisation. Projects do not have their own.
- wilco refuses a zone it cannot count days in: "wilco cannot count days in this time zone. Choose another one."

## Related

- [Plan a sprint](../plan/plan-a-sprint.md)
- [Filter the issue list](../views/filter-the-issue-list.md)
- [Manage people and organisation roles](manage-people.md)
