---
title: Add custom fields
summary: Define a field such as Customer once for the organisation, then show it in the projects that need it, for some issue types, required or not.
for: Organisation Owners and Admins define fields. Project Admins choose which to show in their project.
also: custom field, field, attribute, select, dropdown, multi-select, date field, required field, retire field
---

# Add custom fields

A custom field is a value issues carry beyond the built-in ones, such as Customer or Due. The organisation defines each field once. Each project then chooses whether to show it, and for which issue types. A field shows in the issue's **Details**.

## Create a field

1. Open **Organisation** in the sidebar, under **Workspace**, then **Custom fields**.
2. Click **Create field**.
3. Type a **Name**, such as Customer.
4. Choose a **Type**: **Text**, **Number**, **Date**, **Checkbox**, **Select**, **Multi-select** or **Person**. It cannot change once the field is created.
5. For **Select** and **Multi-select**, add the choices under **Options** with **Add option**. Each option has a colour.
6. Click **Create field**.

![Custom fields with the Create field form open: Name, Type set to Text, the note that the type cannot change, and Create field and Cancel.](../images/fields-create.png)

The field is defined, and no project shows it yet.

## Show it in a project

1. In the project, open **Settings**, then **Fields**.
2. Turn on **Show in Dispatch** beside the field.
3. Under **Show for**, keep **All types**, or pick **Chosen types** and tick the types that have it.
4. Turn on **Required** if people must fill it.

Each switch saves at once.

![Fields of Dispatch: Customer and Due shown for all types and not required, Horizon off.](../images/fields-project.png)

A required field is asked for when someone clears it. Issues that have no value yet are not blocked, and nobody is asked to fill it on old issues.

Turning a field off hides it in this project. The values on its issues are kept, and come back if you turn it on again.

## Change or retire a field

On **Custom fields**, open the field's **⋯** menu:

- **Edit** renames the field, and adds, reorders, recolours or retires options. A retired option stays on the issues that have it.
- **Retire…** takes the field out of every project. wilco asks first. Its values stay on the issues.

Retired fields are listed under **Retired fields**. **Restore** brings one back with its values.

## Limits

- A field's type cannot change. To change it, create a new field and retire the old one.
- At most 50 options a field, retired ones included.
- A **Checkbox** is never required.
- Field names are unique in the organisation.
- Fields of the Ideas board are made by its template and changed from the board. See [Arrange the ideas list](../ideas/arrange-the-ideas-list.md).
- A field cannot be deleted, only retired.

## Related

- [Change an issue's details](../issues/change-an-issues-details.md)
- [Filter the issue list](../views/filter-the-issue-list.md)
- [Change statuses, types and the workflow](change-statuses-types-and-workflow.md)
