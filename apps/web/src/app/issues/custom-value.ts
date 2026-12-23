import { formatDate } from '../ui/format/date';
import type { CustomValue, ProjectDetail, ProjectField, Status } from '@wilco/contracts';
import type { HintMore } from '../commands/issue-hints';
import { mayWork } from '../session/project-role';
import { sendTo } from './move-order';

/** A number as a person types it: digits, an optional minus, and a decimal point or comma. A comma followed by exactly three digits is refused: in English it separates thousands ("1,000"), so reading it as a decimal would save 1 without a word. */
const NUMBER = /^-?\d+(?:\.\d+|,(?!\d{3}$)\d+)?$/;

/** The fields this issue shows (decision 24): switched on, for its type, in the organisation's order. */
export function fieldsFor(fields: readonly ProjectField[], typeId: string): ProjectField[] {
  return fields.filter((field) => field.typeIds === null || field.typeIds.includes(typeId));
}

/** How many fields a row of its type shows in Details, for its skeleton (\`IssueHints\`). */
export const countFields =
  (fields: readonly ProjectField[] = []) =>
  (row: { type: { id: string } }): number =>
    fieldsFor(fields, row.type.id).length;

/** What a view knows of its rows from their project, for their skeletons (`IssueHints`): Details' field rows for each row's type, whether the project has an epic-level type (Details' Parent row), whether the person may work (Send to and the copy line) and Send to's status. Nothing while the project is not read. */
export function hintMore(
  project: ProjectDetail | null | undefined,
): (row: { type: { id: string }; status: Status }) => HintMore {
  if (!project) return () => ({});
  const fields = countFields(project.fields);
  const may = mayWork(project);
  const epics = project.types.some((type) => type.level === 'epic');
  return (row) => ({
    fields: fields(row),
    epics,
    may,
    next: may ? sendTo(project, row.status) : null,
  });
}

/** True for a value that says nothing: none, an empty text, no options. */
export function isEmpty(value: CustomValue | null | undefined): boolean {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** A value in words for the rail and the activity; null when empty. A retired option keeps its label and says so; a person the page cannot name is "Someone". A date stays `YYYY-MM-DD`: the rail formats it. */
export function valueWords(
  field: ProjectField,
  value: CustomValue | null | undefined,
  personName: (id: string) => string | null,
): string | null {
  if (isEmpty(value)) return null;
  const option = (id: string) => {
    const found = field.options.find((each) => each.id === id);
    if (!found) return $localize`Unknown option`;
    return found.retired ? $localize`${found.label}:label: (retired)` : found.label;
  };
  switch (field.type) {
    case 'select':
      return typeof value === 'string' ? option(value) : null;
    case 'multi_select':
      return Array.isArray(value) ? value.map(option).join(', ') : null;
    case 'checkbox':
      return value === true ? $localize`Yes` : $localize`No`;
    case 'user':
      return typeof value === 'string' ? (personName(value) ?? $localize`Someone`) : null;
    default:
      return String(value);
  }
}

/** What a text, number or date input becomes: null for empty, a number for a number field (text that is no number is 'invalid'). */
export function valueFromInput(
  field: Pick<ProjectField, 'type'>,
  typed: string,
): CustomValue | null | 'invalid' {
  const text = typed.trim();
  if (text === '') return null;
  if (field.type === 'number') {
    if (!NUMBER.test(text)) return 'invalid';
    const number = Number(text.replace(',', '.'));
    return Number.isFinite(number) ? number : 'invalid';
  }
  return text;
}

/** A stored date (`YYYY-MM-DD`) in the words the rail and the activity show, "12 Dec 2026", read as UTC so it is the same day in every zone; a display that is no such date stays as it is, so one odd history row cannot break the list. */
export function dateWords(display: string, locale: string): string {
  try {
    return formatDate(`${display}T00:00:00Z`, 'd MMM y', locale, 'UTC');
  } catch {
    return display;
  }
}

/** What the rail says under a field when a save of it was refused (decision 22; settings-issue-fields frame 06, the mockups report's ruling C2-I6: say what to do). */
export function refusalWords(field: Pick<ProjectField, 'name' | 'type'>, code: string): string {
  const name = field.name;
  if (code === 'required') {
    if (field.type === 'date') return $localize`Choose a date for ${name}:field:; it is required.`;
    if (field.type === 'text' || field.type === 'number')
      return $localize`Enter a value for ${name}:field:; it is required.`;
    return $localize`Choose a value for ${name}:field:; it is required.`;
  }
  if (field.type === 'date') return $localize`Enter a date, like 12 Dec 2026.`;
  if (field.type === 'multi_select' && code === 'too_big')
    return $localize`Choose at most 20 options for ${name}:field:.`;
  if (field.type === 'number') return $localize`Enter a number, like 6.`;
  return $localize`This value does not fit ${name}:field:. Choose another.`;
}
