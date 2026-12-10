---
title: Manage people and organisation roles
summary: Let people in, make someone an Owner, Admin or Member of the organisation, and disable or enable an account.
for: Organisation Owners and Admins. Members see the list of people, without email addresses.
also: users, people, invite, add user, admin, owner, roles, disable user, deactivate, offboarding, sign-in link, last seen, last login, activity, assistant, connected
---

# Manage people and organisation roles

Everyone in wilco has an organisation role:

| Role       | May                                                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**  | Everything: also name other Owners, change an Owner's role, and change the organisation's name and time zone.                   |
| **Admin**  | Create projects, administer every project, define custom fields, connect GitHub, and change the roles of Members and Admins.     |
| **Member** | Work in every project the organisation sees, and in private projects they have a role in.                                        |

Open **People** in the sidebar, under **Workspace**.

![People: the sign-in address with Copy link, Find by name or email, and everyone with their role. Piotr's menu is open on Disable Piotr….](../images/people-list.png)

## See who is here and who has an assistant

Next to each person, Owners and Admins see:

- When they last used wilco in a browser: **Seen today**, **Seen 3 days ago**, **Seen 11 Nov**, or **Never signed in**.
- The assistant they used most recently, such as **Claude Code, used today**, or **No assistant yet**. Revoked connections count too.

An assistant working on its own does not count as a visit: it shows as their assistant. On a narrow window or a phone, both show under the email.

Members do not see this.

## Let someone in

There is no invitation. People from your organisation's allowed email domains join by signing in, and become Members.

1. On **People**, click **Copy link**. It copies the address of the sign-in page.
2. Send it to them.

They appear in the list after their first sign-in. Which domains are allowed is set by whoever runs your wilco.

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

- Only an Owner can make someone an Owner, or change or disable an Owner. An Admin's list says "Only an Owner can change an Owner."
- The organisation always keeps one active Owner. The last one cannot change their own role: make someone else an Owner first.
- Nobody can disable themselves.
- People are never deleted, only disabled, so their history keeps their name.
- Project roles are set on each project's **Members** page. See [Give people a role in a project](give-people-a-role.md).

## Related

- [Who sees what](who-sees-what.md)
- [Give people a role in a project](give-people-a-role.md)
- [Set the organisation's name and time zone](set-the-organisation-name-and-time-zone.md)
