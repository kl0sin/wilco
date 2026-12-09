---
title: Put in an idea
summary: Write down an idea in one line, what and why, and find it on the Ideas list, where the board weighs it before it becomes work.
for: People on the board. Everyone in the organisation reads the organisation's Ideas; a project's own Ideas are read by whoever reads the project.
also: idea, request, feature request, suggestion, product idea, proposal, intake, roadmap, discovery
---

# Put in an idea

An idea is something someone would like the product to do, before anyone plans work for it, such as "Drivers see tomorrow's first stop before they leave". Ideas live on **Ideas**, apart from the projects' issues, so the business can weigh them and follow them to delivery.

Open **All ideas** in the sidebar, under **Workspace**. If you can read more than one place for ideas, pick one: **The organisation's ideas**, or a project's own, such as **Dispatch's ideas**. See [Give a project its own ideas](give-a-project-its-own-ideas.md).

## Who can put one in

- **The organisation's ideas**: everyone in the organisation reads them. The people on the board (its members) put ideas in, post updates and change fields. Anyone on the board can add you: open **Members** in the Ideas header.
- **A project's own ideas**: whoever reads the project reads them; its Members and Admins put ideas in.

If you only read, the list says so above the ideas: "You can read everything here; anyone on the board can add you to change it."

## Put it in

1. On **Ideas**, click **New idea** (or press C). The caret goes to the first line of the list.
2. Write what, then a sentence on why. The first sentence becomes the title, the rest the description. wilco shows how it splits as you type.
3. Press Enter.

![The idea line with "Drivers see tomorrow’s first stop before they leave. The depot loads the van in the order of the route." typed, and under it Title and Why as wilco splits them.](../images/idea-adder.png)

wilco says under the line where it went, such as "Just put in: Drivers see tomorrow's first stop before they leave, under Not placed.", with the title as a link. The line stays open for the next idea.

A new idea starts at the stage **New, waiting to be looked at**, with no owner and no fields set, in the group **Not placed**. Anyone on the board can then give it an owner, a horizon (**Now**, **Next** or **Later**), an impact, an effort and more, on its row or on its page.

## The stages

Every idea is at one stage. The stage changes on the idea's page, from the control above its title.

| Stage                        | It means                                         |
| ---------------------------- | ------------------------------------------------ |
| New, waiting to be looked at | Nobody has placed it yet.                        |
| Being worked out             | Talking to customers before anyone builds.       |
| Being built                  | The work is under way in the delivery projects.  |
| Shipped                      | In customers' hands.                             |
| Not doing                    | Decided against, with the reason.                |

Moving an idea to **Not doing** asks "Why not? Everyone on the board reads this." and needs an answer. Moving it to **Shipped** asks "What changed for customers?", which you may leave empty. Shipped and Not doing ideas are in the last two groups of the list, folded.

To decide against an idea, move it to **Not doing** with a reason. An idea put in by mistake or twice can be deleted by an Admin of the Ideas, as an issue is. See [Delete and restore an issue](../issues/delete-and-restore-an-issue.md).

## Write more about it

Open the idea by clicking its title. The first paragraph of the description is the pitch the list shows under the title. The rest is under **Why it matters, and for whom**. Click **Edit** (or press E) to change it, as on any issue. See [Write a description](../issues/write-a-description.md).

Comments, files and links work as on any issue. See [Comment and mention people](../issues/comment-and-mention-people.md).

## With an assistant

An assistant connected with **Read and change issues** can put ideas in for you. Ask, for example:

- "Put in an idea on the Ideas board: drivers see tomorrow's first stop before they leave, because the depot loads the van in route order."
- "List the ideas on the Ideas board that are not placed yet."
- "Set the horizon of IDEA-12 to Next, its impact to High and its effort to Low."

The tools are `create_issue` in the Ideas project, with the type Idea, `update_issue` with `fields` for Horizon, Impact, Effort, Area and the board's other fields, and `list_ideas`.

## Related

- [Follow an idea to delivery](follow-an-idea-to-delivery.md)
- [Arrange the ideas list](arrange-the-ideas-list.md)
- [Read the briefing](read-the-briefing.md)
- [Give a project its own ideas](give-a-project-its-own-ideas.md)
