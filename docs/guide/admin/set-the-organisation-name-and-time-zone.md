---
title: Set the organisation's name and time zone
summary: Name your organisation and choose the time zone wilco counts days in, for every board, backlog and filter.
for: Organisation Owners. Everyone else can read these settings.
also: organisation settings, company name, timezone, time zone, today, midnight, workspace settings
---

# Set the organisation's name and time zone

The organisation's time zone decides when a day ends in wilco: what "today" is on every board and backlog, how days in a status are counted, and which day the **Resolved since** filter starts from. Set it to where most of your team works.

Only Owners change these settings. Others read "Only an Owner can change the name and time zone."

1. Open **Organisation** in the sidebar, under **Workspace**. **General** opens.
2. Change the **Name** if you need to.
3. Open **Time zone** and pick one. Type a city, a region or an offset such as +5:30 to find it. Each zone shows its offset and the time there now. **Use your time zone**, under it, picks the zone of your computer.
4. Read **Before you save**: it says how the change moves the end of the day, and whether "today" becomes another day.
5. Click **Save** in the bar at the foot.

![Organisation settings, General: the Name Saltmarsh Haulage, the Time zone UTC with its offset and time, the sentence Today in the organisation is Friday, December 4, and Use your time zone.](../images/org-general.png)

wilco says "Saved" and the line under **Time zone** says what today is in the organisation.

## What changes, and what does not

| Changes at once, in every project                              | Stays as it is                |
| -------------------------------------------------------------- | ----------------------------- |
| When a day ends, and so what "today" is on boards and backlogs | The dates of sprints          |
| Days in a status, as cards count them                          | The time of every past change |
| Which days the **Resolved since** filter counts                |                               |

## Limits

- One time zone for the whole organisation. Projects do not have their own.
- wilco refuses a zone it cannot count days in: "wilco cannot count days in this time zone. Choose another one."

## Related

- [Plan a sprint](../plan/plan-a-sprint.md)
- [Filter the issue list](../views/filter-the-issue-list.md)
- [Manage people and organisation roles](manage-people.md)
