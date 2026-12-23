---
title: Words wilco uses
summary: What each word in wilco means, with the word Jira uses for the same thing.
for: Everyone who signs in to wilco.
also: glossary, terms, vocabulary, Jira, story points, fix version, watcher, JQL, filter, transition, version
---

# Words wilco uses

Each word as wilco uses it on screen and in this guide. Where Jira uses another word, it is in the last column.

## Work

| wilco                | What it is                                                                                                              | In Jira                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Project              | A team's place for its work, with its own issues, people, statuses and settings. Its key, such as DSP, starts every issue's key. | Project                     |
| Issue                | One piece of work, such as a task or a bug. Each has a key, such as DSP-14.                                             | Issue, work item            |
| Type                 | What kind of issue it is: **Task**, **Bug** or **Epic**, or a type an Admin added.                                       | Issue type                  |
| Epic                 | An issue that groups other issues, which name it as their **Parent**.                                                    | Epic                        |
| Parent               | The epic an issue belongs to.                                                                                           | Parent, epic link           |
| Status               | Where an issue is now, such as **To do**, **In progress** or **Done**.                                                   | Status                      |
| Workflow             | Which status an issue may move to from which.                                                                           | Workflow, transitions       |
| Done                 | Finished. Every status in the done group counts as Done, such as **Done** and **Closed**.                               | Done, resolved              |
| Resolution           | Why a finished issue ended, such as Duplicate. Asked for by some done statuses.                                         | Resolution                  |
| Assignee             | The one person working on the issue.                                                                                    | Assignee                    |
| Reporter             | Who created the issue.                                                                                                  | Reporter                    |
| Priority             | How urgent it is, from **Highest** to **Lowest**.                                                                        | Priority                    |
| Size                 | How big it is: XS, S, M, L or XL.                                                                                       | Story points, estimate      |
| Label                | A free word on an issue, such as `mobile`, used to find and filter.                                                     | Label                       |
| Custom field         | A field the organisation's Owners and Admins defined, such as Customer or Due, shown in the projects that need it.       | Custom field                |
| Linked issues        | Issues that block, are blocked by, duplicate or relate to this one.                                                     | Issue links                 |
| Activity             | The comments and every change of an issue, with who made it and when.                                                   | Activity, history, comments |
| Copy line for assistant | A line that tells an assistant to start the issue.                                                                   | (none)                      |

## Planning

| wilco          | What it is                                                                                         | In Jira                   |
| -------------- | -------------------------------------------------------------------------------------------------- | ------------------------- |
| Backlog        | The project's open issues in one order, with the sprints above it.                                 | Backlog                   |
| Sprint         | A planned stretch of time, with a first day and a length, and the issues to finish in it.          | Sprint                    |
| Board          | The issues as cards in columns, one column per status.                                             | Board                     |
| Release        | A set of issues that go out together, such as 1.1.                                                | Version, fix version      |
| Next release   | The release that ships next. Every project that has releases always has one.                       | Unreleased version        |
| Ship           | Mark a release as gone out.                                                                         | Release a version         |
| Environment    | A place the code runs, such as staging or production, followed from GitHub.                        | Deployment environment    |
| Rule           | Moves an issue when its code moves, such as a merged pull request to Ready for QA.                 | Automation rule           |
| The epic's branch | The branch an epic's work gathers in before it goes into main, found by the epic's key or set by hand. | Feature branch |

## Finding and following

| wilco          | What it is                                                                                       | In Jira                       |
| -------------- | ------------------------------------------------------------------------------------------------ | ----------------------------- |
| For you        | Your desk: what needs you, your work, what is coming and what moved on what you follow.          | Notifications, Your work      |
| Follow         | Get news of an issue on **For you**.                                                              | Watch                         |
| Mention        | @ and a name in a comment or description, which tells that person.                               | Mention                       |
| Filters        | The choices above a list, such as Type and Label, kept in the page's address.                    | Filter, JQL                   |
| View           | Filters saved with a name, for everyone in the project.                                          | Saved filter, quick filter    |
| Preview        | The issue shown beside a list, without leaving it.                                               | Issue detail view             |
| Command menu   | ⌘K: find and act from the keyboard.                                                              | Search, quick search          |

## Ideas

| wilco          | What it is                                                                                         | In Jira (Product Discovery) |
| -------------- | -------------------------------------------------------------------------------------------------- | --------------------------- |
| Idea           | Something worth doing, before it is planned as work.                                               | Idea                        |
| Ideas board    | The organisation's list of ideas, under **Workspace**.                                             | Discovery project           |
| Stage          | Where an idea is, such as Being built or Not doing.                                                               | Status                      |
| Owner          | The person who looks after an idea.                                                                | Assignee                    |
| Raised by      | Who put the idea in.                                                                               | Creator                     |
| Status update  | A short note on an idea, with its health: **On track**, **At risk** or **Off track**.              | Insight, update             |
| Delivered by   | The epics and issues that make an idea happen.                                                     | Linked delivery tickets     |
| Briefing       | The week's summary of the ideas.                                                                   | (none)                      |

## Customer Service

| wilco             | What it is                                                                                                         | In Jira (Service Management) |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| Customer          | A person at a client company who asks for help in the portal. Never a member of the organisation.                  | Customer                     |
| Request           | An issue a customer raised in the portal, with a number for their company, such as Request 14.                      | Request                      |
| Portal            | The customer's own pages at `/support`: the products they may ask about, their company's requests, and the conversation. | Customer portal         |
| Reply             | A comment on a request that the customer sees and gets by email. Written with **Reply to customer**.                | Public comment, reply to customer |
| Internal note     | A comment on a request that only the team sees. It is the default.                                                  | Internal comment             |
| Company           | The client a customer belongs to. A project gives companies access, and everyone at a company sees its requests.   | Organization                 |
| Customer requests | A project's queue of the requests that wait for the team, in its sidebar.                                          | Queue                        |
| Response targets  | How soon a project's team means to reply to a request first, and to solve it.                                      | SLA                          |
| Fixed, not out yet | A Done request whose customer hears it is solved once the release with its fix ships. | (none)                       |

## People and access

| wilco              | What it is                                                                                     | In Jira                     |
| ------------------ | ---------------------------------------------------------------------------------------------- | --------------------------- |
| Organisation       | Everyone who uses this wilco, with its name and time zone.                                     | Site                        |
| Owner              | An organisation role that can do everything, including naming other Owners and changing the organisation's settings.                                 | Site admin                  |
| Admin              | In the organisation: manages people, creates projects and is an Admin of every project. In a project: manages its members and settings, and deletes issues. | Administrator, project admin |
| Member             | In a project: works on its issues and plans. In the organisation: the role most people have.   | User, project member        |
| Viewer             | In a project: reads everything, changes nothing.                                               | Browse-only user            |
| Connection         | An assistant allowed to work in wilco as you.                                                  | API token, app access       |
| Token              | A secret for a script or an assistant that cannot sign in with a browser.                      | API token                   |
| Invitation         | An Owner's or Admin's leave for one email address to sign in, with a role.                     | Invite user                 |

## Related

- [Sign in and find your way](sign-in-and-find-your-way.md)
- [Who sees what](../admin/who-sees-what.md)
- [Keyboard shortcuts](keyboard-shortcuts.md)
