---
title: Who sees what
summary: What each organisation role and project role may do, how a project's visibility changes that, and what an assistant may do.
for: Everyone. Owners and Admins use it to decide roles and visibility.
also: permissions, roles, access, security, private project, viewer, member, admin, owner, read-only, visibility, customer, portal
---

# Who sees what

Two kinds of role decide what you can do in wilco:

- Your **organisation role**: Owner, Admin or Member. See [Manage people and organisation roles](manage-people.md).
- A **project role** in some projects: Admin, Member or Viewer. See [Give people a role in a project](give-people-a-role.md).

Where several roles reach a project, the highest one counts.

## The organisation roles

| Can                                                        | Owner | Admin | Member |
| ---------------------------------------------------------- | :---: | :---: | :----: |
| Work in every project everyone in the organisation sees    | Yes   | Yes   | Yes    |
| See and administer every project, private ones included    | Yes   | Yes   |        |
| Create projects and start the Ideas board                  | Yes   | Yes   |        |
| Define custom fields                                       | Yes   | Yes   |        |
| Connect GitHub                                             | Yes   | Yes   |        |
| Add customer companies and their people under **Customers** | Yes  | Yes   |        |
| See people's email addresses on **People**                 | Yes   | Yes   |        |
| See when people were last here, their assistant, projects and the day they joined, on **People** | Yes | Yes |  |
| Change the roles of Members and Admins, disable and enable them | Yes | Yes |      |
| Invite people as Members or Admins, and cancel their invitations | Yes | Yes |      |
| Invite an Owner, or cancel an Owner's invitation           | Yes   |       |        |
| Name Owners, and change or disable an Owner                | Yes   |       |        |
| Change the organisation's name and time zone               | Yes   |       |        |
| See wilco's version, and hear when a newer one is out       | Yes   | Yes   |        |

## The project roles

| Can                                                              | Admin | Member | Viewer |
| ---------------------------------------------------------------- | :---: | :----: | :----: |
| Read issues, comments, history and settings                      | Yes   | Yes    | Yes    |
| Create, edit, move and comment on issues; attach files           | Yes   | Yes    |        |
| Plan sprints, the backlog, epics and releases                    | Yes   | Yes    |        |
| Change settings: statuses, types, workflow, fields, code, rules  | Yes   |        |        |
| Turn sprints on or off                                           | Yes   |        |        |
| Put back a rule's move                                           | Yes   | Yes    |        |
| Set an epic's branch by hand                                     | Yes   | Yes    |        |
| Write internal notes and replies to customers on requests, or mark one **Nothing to answer** | Yes | Yes |  |
| Switch Customer Service on, set it up, give companies access     | Yes   |        |        |
| Choose who hears about requests; turn it on for yourself         | Yes   | Yourself | Yourself |
| Give, change and take away roles on **Members**                  | Yes   |        |        |
| Delete issues, and anyone's comments and files                   | Yes   |        |        |
| See and restore deleted issues                                   | Yes   |        |        |
| Archive and unarchive the project                                | Yes   |        |        |

## How a project's visibility counts

A project's **Who sees it**, in its **Settings** under **General**, decides what everyone else gets:

| Who sees it                                                       | Organisation Members without a role there         | People with a role there        |
| ----------------------------------------------------------------- | ------------------------------------------------- | ------------------------------- |
| **Everyone in the organisation**                                  | Work as Members.                                   | Their role, or Member if higher. |
| **Everyone in the organisation reads it; its members change it**  | Read it, as Viewers.                              | Their role.                     |
| **Private**                                                       | Do not see it at all.                             | Their role.                     |

A private project is hidden completely from people without a role in it: it appears in no list, search or menu, and its address answers "Project not found", as if it did not exist. A link to one of its issues says "Issue not found" and "If someone sent you this link, ask them to add you to its project.", the same as for a key that never existed. Organisation Owners and Admins see it.

A project's own Ideas follow the project: everyone who reads the project reads them, and its Members and Admins change them.

The organisation's Ideas board has one more rule: anyone on it adds people to it as Members, takes Members off, and adds fields and options to the board. See [Start the Ideas board](start-the-ideas-board.md).

## Customers

Customers are not people of your organisation. They sign in to the portal at `/support` and nowhere else. They see the products their company was given access to, and only their own company's requests with the replies on them: never an internal note, a project's key, or any page of the team's. See [Run Customer Service](run-customer-service.md).

## Who can be assigned

An issue can be assigned only to someone who can read its project. The assignee list shows only them.

## Assistants

An assistant connected to wilco works as you and never does more than you can. On top of that, its connection limits it:

- **Read issues** reads; **Read and change issues** also creates, edits, moves and comments, and deletes issues where you are an Admin.
- It reaches all the projects you can see, or only the ones you chose.
- It never changes settings, roles, people or projects, and never restores a deleted issue, whatever your roles.

When you lose access to a private project, connections you limited to it stop working there. When your account is disabled, all of them stop. See [Connect Claude or another assistant](../assistants/connect-an-assistant.md).

## Related

- [Manage people and organisation roles](manage-people.md)
- [Give people a role in a project](give-people-a-role.md)
- [Create a project](create-a-project.md)
