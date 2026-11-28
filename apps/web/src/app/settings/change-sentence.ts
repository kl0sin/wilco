import type { ConfigChange } from '@wilco/contracts';

/** The words for the parts an entry says changed (decision 26's `fields`). */
const PARTS: Readonly<Record<string, string>> = {
  name: $localize`name`,
  description: $localize`description`,
  icon: $localize`icon`,
  level: $localize`level`,
  color: $localize`colour`,
  category: $localize`category`,
  resolutions: $localize`resolutions`,
};

/** "name and colour", "category, colour, and resolutions": a list in the page's language (settings-changes mockup, ruling C1-I16). */
const parts = (fields: readonly string[], locale: string) =>
  new Intl.ListFormat(locale, { type: 'conjunction' }).format(
    fields.map((field) => PARTS[field] ?? field),
  );

// The subject with its kind, or a whole phrase when it no longer exists (never "the status" before a name that is gone).
const theType = (change: ConfigChange) =>
  change.subject === null
    ? $localize`an issue type that no longer exists`
    : $localize`the issue type ${change.subject}:name:`;
const theStatus = (change: ConfigChange) =>
  change.subject === null
    ? $localize`a status that no longer exists`
    : $localize`the status ${change.subject}:name:`;
const theField = (change: ConfigChange) =>
  change.subject === null
    ? $localize`a field that no longer exists`
    : $localize`the field ${change.subject}:name:`;

/** What one entry of a project's changes says after the person's name (decision 27, settings-changes frame 01). Names are the ones the list was read with. */
export function changeSentence(change: ConfigChange, projectName: string, locale: string): string {
  switch (change.action) {
    case 'project_created':
      return $localize`created ${projectName}:project:`;
    case 'project_updated':
      return $localize`changed the project’s ${parts(change.fields, locale)}:parts:`;
    case 'project_visibility_changed':
      return change.to === 'private'
        ? $localize`made ${projectName}:project: private`
        : change.to === 'organisation_read'
          ? $localize`made ${projectName}:project: read by everyone in the organisation and changed by its members`
          : $localize`made ${projectName}:project: visible to everyone in the organisation`;
    case 'project_archived':
      return $localize`archived ${projectName}:project:`;
    case 'project_unarchived':
      return $localize`unarchived ${projectName}:project:`;
    case 'issue_type_added':
      return $localize`added ${theType(change)}:type:`;
    case 'issue_type_changed':
      return $localize`changed the ${parts(change.fields, locale)}:parts: of ${theType(change)}:type:`;
    case 'issue_type_retired':
      return change.movedTo === null
        ? $localize`removed ${theType(change)}:type:`
        : $localize`removed ${theType(change)}:type: and moved its issues to ${change.movedTo}:target:`;
    case 'issue_types_reordered':
      return $localize`reordered the issue types`;
    case 'status_added':
      return $localize`added ${theStatus(change)}:status:`;
    case 'status_changed':
      return $localize`changed the ${parts(change.fields, locale)}:parts: of ${theStatus(change)}:status:`;
    case 'status_retired':
      return change.movedTo === null
        ? $localize`removed ${theStatus(change)}:status:`
        : $localize`removed ${theStatus(change)}:status: and moved its issues to ${change.movedTo}:target:`;
    case 'statuses_reordered':
      return $localize`reordered the statuses`;
    case 'workflow_changed':
      return $localize`changed the workflow`;
    case 'project_field_changed':
      // ponytail: an entry that changed only Required or the types reads "showed the field Customer" too (its details do not say which part changed); add the parts to its details when a person finds this too vague.
      return change.enabled
        ? $localize`showed ${theField(change)}:field:`
        : $localize`hid ${theField(change)}:field:`;
  }
}
