---
title: Manage people and organisation roles
summary: Let people in or invite them, make someone an Owner, Admin or Member of the organisation, and disable or enable an account.
for: Organisation Owners and Admins. Members see the list of people, without email addresses.
also: users, people, invite, invitation, Gmail, add user, admin, owner, roles, disable user, deactivate, offboarding, sign-in link, last seen, last login, activity, assistant, connected, projects
---

# Manage people and organisation roles

Everyone in wilco has an organisation role:

| Role       | May                                                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**  | Everything: also name other Owners, change an Owner's role, and change the organisation's name and time zone.                   |
| **Admin**  | Create projects, administer every project, define custom fields, connect GitHub, and change the roles of Members and Admins.     |
| **Member** | Work in every project the organisation sees, and in private projects they have a role in.                                        |

Open **People** in the sidebar, under **Workspace**.

Customers of Customer Service are not people of the organisation and are not listed here. They are under **Organisation › Customers**. See [Run Customer Service](run-customer-service.md).

![People: "People from example.com join by signing in at" the sign-in address, Copy link and Invite; Find by name or email and the chips, Invited last; the table, first kasia.m@example.org marked Invited, "Invited today by Anna K.", Member, Never signed in, then everyone with their role, last seen, assistant, projects and the day they joined. Piotr's menu is open on Disable Piotr….](../images/people-list.png)

## See who is here and who has an assistant

Owners and Admins see everyone in a table:

- **Last seen**: when they last used wilco in a browser, such as **Today**, **3 days ago**, **11 Nov**, or **Never signed in**. A green dot marks today.
- **Assistant**: the one they used most recently, such as **Claude Code**, or **No assistant yet**. Only a live connection counts: someone whose connections were all revoked or have expired shows **No assistant yet** again. An assistant whose name wilco does not know shows as **An assistant**.
- **Projects**: up to three of the projects they were added to, where they worked last first, and "and more" when there are others. Archived projects and Ideas boards are left out. Select them to see every project with their role there; past eight, **Find a project** narrows the list. An Owner or Admin reads **Every project**: the organisation role makes them Admin in each.
- **Joined**: the day they first signed in.

An assistant working on its own does not count as a visit: it shows as their assistant.

Click a column's name to sort by it, and again to turn the order round. The chips above narrow the table: **No assistant yet**, **Not seen for 2 weeks**, **Disabled** and **Invited**. **Everyone** shows all again. On a narrow window or a phone, each person is a block of lines, and **Sort** above them orders them by any column, either way, such as **Last seen, most recent first**.

Members see only the names and roles.

## Let someone in

People from your organisation's allowed email domains join by signing in, and become Members.

1. On **People**, click **Copy link**. It copies the address of the sign-in page.
2. Send it to them.

They appear in the list after their first sign-in. Which domains are allowed is set by whoever runs your wilco; a wilco may have none.

## Invite someone

Anyone else joins by invitation. An invitation names their email address and the organisation role they get: **Member** or **Admin**, or **Owner** when an Owner invites.

1. On **People**, click **Invite**.
2. Type their address and choose their **Role**. The field is **Email**, or **Google address** where your wilco signs people in with Google only; the line under it says which.
3. Click **Invite**.

![The Invite line under the People header: Google address with zofia.l@example.org typed, Role set to Member, Invite and Cancel, and under them "They sign in with Google on this address and join with this role. wilco sends no email: tell them yourself."](../images/people-invite.png)

wilco says it, such as "zofia.l@example.org invited as Member.", and they show at the top of the table with **Invited** and "Invited today by Anna K.", until they sign in. The **Invited** chip shows only them. To cancel an invitation, click **⋯** (**More for zofia.l@example.org**) on its row and choose **Cancel invitation**.

- Where the line says "wilco emails them an invitation. They join with this role.", they get an email with a link. They click **Join** and the address in it, type their name, and are in. The link works once, for 7 days; after that they ask for a new one on the sign-in page.
- Where it says "wilco sends no email", tell the person to sign in with Google, with the account of that address.
- At their first sign-in they join with the invited role, and the invitation is used. After that they keep getting in, until someone disables them.
- An invitation matches the address whatever its letter case, and for Gmail whatever dots it has before the `@`: an invitation for `Jan.Kowalski@gmail.com` lets `jankowalski@gmail.com` in.
- An address that already belongs to someone in wilco cannot be invited. If they are disabled, enable them instead.
- An Owner or Admin can cancel an open invitation; its link then opens nothing. Only an Owner can invite an Owner or cancel an Owner's invitation.
- An invitation gives no project. Give them their projects on each project's **Members** page after their first sign-in.

## Change someone's role

1. Find the person. **Find by name or email** narrows the list.
2. Click their role and choose another.

Some changes ask first:

- **Make Piotr an Owner?** Owners can do everything, including changing your role and disabling you.
- **Make Piotr an Admin?** or **Make Piotr a Member?** when you lower someone: they lose what the role gave. Project roles given to them stay.
- Lowering yourself asks too, such as "Make yourself an Admin?"

wilco says the result, such as "Piotr is now an Admin."

## Disable or enable an account

1. Click **⋯** (**More for Piotr**) on their row.
2. Choose **Disable Piotr…**.
3. wilco asks first. Click **Disable Piotr**.

Piotr is signed out everywhere at once and cannot sign in again. Every assistant connection and token he made stops working. His issues, comments and history stay. His row says **Disabled**.

To let him back in, open the same menu and choose **Enable Piotr**. His old assistant connections stay revoked: he connects again.

## Limits

- Only an Owner can make someone an Owner, or change or disable an Owner. An Owner's role menu tells an Admin "Only an Owner can change an Owner."
- The organisation always keeps one active Owner. The last one cannot change their own role, and their role menu says so: make someone else an Owner first.
- Nobody can disable themselves.
- People are never deleted, only disabled, so their history keeps their name.
- Project roles are set on each project's **Members** page. See [Give people a role in a project](give-people-a-role.md).

## Related

- [Who sees what](who-sees-what.md)
- [Give people a role in a project](give-people-a-role.md)
- [Set the organisation's name and time zone](set-the-organisation-name-and-time-zone.md)
