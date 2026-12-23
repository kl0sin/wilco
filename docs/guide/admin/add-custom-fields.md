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

![Fields of Dispatch in two columns: Customer and Due shown for all types and not required; Horizon, Area, Goal and the other fields off, each saying "Off. Values on issues are kept."](../images/fields-project.png)

A required field is asked for when someone clears it. Issues that have no value yet are not blocked, and nobody is asked to fill it on old issues.

The project's **Changes** says who showed or hid a field, who made it required or not required, and who changed which issue types show it.

One call through the API can change several parts of a field at once, such as show it and change which issue types show it. **Changes** then names only one part: shown or hidden first, then required or not required, then the issue types.

Turning a field off hides it in this project. The values on its issues are kept, and come back if you turn it on again.

A **Select** or **Multi-select** with no options yet offers nothing on an issue. To Owners and Admins its menu says "Nothing to choose from. Add options in Organisation › Custom fields."

## Change or retire a field

On **Custom fields**, open the field's **⋯** menu:

- **Edit** renames the field, and adds, reorders, recolours or retires options. A retired option is no longer offered, but stays on the issues that have it. **Restore** beside it brings it back.
- **Retire…** takes the field out of every project. wilco asks first. Its values stay on the issues.

Retired fields are listed under **Retired fields**. **Restore** brings one back with its values.

## Limits

- A field's type cannot change. To change it, create a new field and retire the old one.
- At most 50 options a field, retired ones included.
- A **Checkbox** is never required.
- Field names are unique in the organisation.
- The Ideas board's fields, such as Horizon, are made by its template. They are listed here too, and people on the board also change them from the board. See [Arrange the ideas list](../ideas/arrange-the-ideas-list.md).
- A field cannot be deleted, only retired.

## With an assistant

An assistant reads a project's fields with `get_project_schema`, and sets their values with `create_issue` and `update_issue`, by the field's name in any case: an option's label, a list of labels for a **Multi-select**, a person, a number, a date, a text, or true or false. It can clear a value, but not a required one. A retired option is refused unless the issue has it already. A field with no options yet answers, for example, "Area has no options yet. Add them in the app first." One whose options are all retired answers "Every option of Area is retired. An Owner or Admin can restore one or add one in the app." An assistant never creates or changes a field.

## Related

- [Change an issue's details](../issues/change-an-issues-details.md)
- [Filter the issue list](../views/filter-the-issue-list.md)
- [Change statuses, types and the workflow](change-statuses-types-and-workflow.md)
