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
const theView = (change: ConfigChange) =>
  change.subject === null ? $localize`a view` : $localize`the view ${change.subject}:name:`;
const theRule = (change: ConfigChange) =>
  change.subject === null ? $localize`a rule` : $localize`the rule ${change.subject}:name:`;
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
      // The part that changed (`fields`, since 2026-12-18): Required, then the types; a switch shown or hidden, and an entry written before the parts were (no `fields`), say the switch.
      if (change.fields.length > 0 && !change.fields.includes('enabled')) {
        if (change.fields.includes('required'))
          return change.required
            ? $localize`made ${theField(change)}:field: required`
            : $localize`made ${theField(change)}:field: not required`;
        return $localize`changed which issue types show ${theField(change)}:field:`;
      }
      return change.enabled
        ? $localize`showed ${theField(change)}:field:`
        : $localize`hid ${theField(change)}:field:`;
    case 'board_view_default_changed':
      return $localize`made their view the board’s default: ${viewWords(change, locale)}:view:`;
    // Saved views (views design, "Routes and contracts"): the view's name as read, never a count.
    case 'view_created':
      return $localize`saved ${theView(change)}:view:`;
    case 'view_changed':
      return change.fields.includes('name') && !change.fields.includes('query')
        ? $localize`renamed ${theView(change)}:view:`
        : $localize`changed ${theView(change)}:view:`;
    case 'views_reordered':
      return $localize`reordered the views`;
    case 'view_removed':
      return $localize`removed ${theView(change)}:view:`;
    case 'view_restored':
      return $localize`put back ${theView(change)}:view:`;
    // Rules that move issues with their code (code rules design, decision 10): who set a rule up, by its name as read.
    case 'code_rule_added':
      return $localize`turned on ${theRule(change)}:rule:`;
    case 'code_rule_changed':
      return change.fields.length === 1 && change.enabled !== null
        ? change.enabled
          ? $localize`turned on ${theRule(change)}:rule:`
          : $localize`turned off ${theRule(change)}:rule:`
        : $localize`changed ${theRule(change)}:rule:`;
    case 'code_rule_removed':
      return $localize`removed ${theRule(change)}:rule:`;
    case 'code_rules_reordered':
      return $localize`reordered the rules`;
    // Customer Service (Customer Service design): its switch, and what customers see or how requests are counted.
    case 'customer_service_switched':
      return change.enabled
        ? $localize`turned Customer Service on`
        : $localize`turned Customer Service off`;
    case 'customer_service_changed':
      return $localize`changed the Customer Service settings`;
    // The sprints switch (sprints switch design).
    case 'project_sprints_changed':
      return change.enabled ? $localize`turned sprints on` : $localize`turned sprints off`;
  }
}

/** The list's own words for its built-in columns (Ideas design, "Data"). */
const COLUMNS: Readonly<Record<string, () => string>> = {
  health: () => $localize`Health`,
  update: () => $localize`Latest update`,
  delivery: () => $localize`Delivery`,
  owner: () => $localize`Owner`,
  stage: () => $localize`Stage`,
  raised: () => $localize`Raised by`,
  comment: () => $localize`Last comment`,
  updated: () => $localize`Updated`,
};
const GROUPS: Readonly<Record<string, () => string>> = {
  stage: () => $localize`grouped by stage`,
  owner: () => $localize`grouped by owner`,
  health: () => $localize`grouped by health`,
  none: () => $localize`not grouped`,
};
const SORTS: Readonly<Record<string, () => string>> = {
  health: () => $localize`health, worst first`,
  delivery: () => $localize`delivery, furthest first`,
  update: () => $localize`latest update, newest first`,
  title: () => $localize`title`,
  updated: () => $localize`updated, newest first`,
};

/** "Health, Latest update, Delivery, Impact, Effort, Owner; grouped by Horizon; our order" (Ideas design, "API"): the columns named and never counted, the one that is the groups left out as the list leaves it out (never the health), a field by its name now. */
function viewWords(change: ConfigChange, locale: string): string {
  const view = change.view ?? { columns: [], group: 'stage', sort: 'rank', fields: {} };
  const field = (id: string) => view.fields[id.slice(6, 42)];
  const named = (id: string) => field(id)?.name ?? $localize`a field that no longer exists`;
  const columns = view.columns
    .filter((id) => id === 'health' || id !== view.group) // the health is the state zone's, drawn whatever the groups
    .map((id) => (id.startsWith('field:') ? named(id) : (COLUMNS[id]?.() ?? id)));
  const group = view.group.startsWith('field:')
    ? $localize`grouped by ${named(view.group)}:field:`
    : (GROUPS[view.group]?.() ?? view.group);
  return [
    columns.length
      ? new Intl.ListFormat(locale, { type: 'unit', style: 'short' }).format(columns)
      : $localize`no columns`,
    group,
    view.sort === 'rank'
      ? $localize`our order`
      : $localize`sorted by ${sortWords(view.sort, field, named)}:sort:`,
  ].join('; ');
}

/** A sort as the Sort menu says it: a built-in with its direction, a field by its name, and a field's other direction by its kind ("Effort, lowest first"). */
function sortWords(
  sort: string,
  field: (id: string) => NonNullable<ConfigChange['view']>['fields'][string] | undefined,
  named: (id: string) => string,
): string {
  if (!sort.startsWith('field:')) return SORTS[sort]?.() ?? sort;
  const name = named(sort);
  if (!sort.endsWith(':reverse')) return name;
  const kind = field(sort);
  if (kind?.scale || kind?.type === 'number') return $localize`${name}:field:, lowest first`;
  if (kind?.type === 'date') return $localize`${name}:field:, latest first`;
  if (kind?.type === 'select' || kind?.type === 'multi_select')
    return $localize`${name}:field:, last option first`;
  return $localize`${name}:field:, Z to A`;
}
