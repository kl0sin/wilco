import type { IssueType, PersonRef, Priority, Size } from '@wilco/contracts';
import { PRIORITY_NAMES } from '../ui/atoms/priority-label';
import { SIZE_NAMES, SIZE_NONE } from '../ui/atoms/size-label';
import type { SelectOption } from '../ui/molecules/select';

/** What the Details rail's pickers offer, in order (issue-c-rail frames 04 to 06). Each option's label is the words its trigger's name says ("Assignee: Piotr", "Size: Large"). */
/** `face`, not the select's own `person`: the rail draws the option with its template. */
export type PersonOption = SelectOption<string | null> & { face: PersonRef | null };
export type TypeOption = SelectOption<string> & { type: IssueType };
export type SizeOption = SelectOption<Size | null> & { size: Size | null };

const PRIORITIES: readonly Priority[] = ['highest', 'high', 'medium', 'low', 'lowest'];
const SIZES: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];

export function personOption(person: PersonRef): PersonOption {
  return { value: person.id, label: person.name, face: person };
}

/** Unassigned first, then the people in the order the store gives. */
export function assigneeOptions(people: readonly PersonRef[]): PersonOption[] {
  return [{ value: null, label: $localize`Unassigned`, face: null }, ...people.map(personOption)];
}

export function typeOption(type: IssueType): TypeOption {
  return { value: type.id, label: type.name, type };
}

export function typeOptions(types: readonly IssueType[]): TypeOption[] {
  return types.map(typeOption);
}

/** Highest to Lowest. */
export function priorityOptions(): SelectOption<Priority>[] {
  return PRIORITIES.map((value) => ({ value, label: PRIORITY_NAMES[value] ?? value }));
}

/** None first, then XS to XL. */
export function sizeOptions(): SizeOption[] {
  return [
    { value: null, label: SIZE_NONE, size: null },
    ...SIZES.map((size) => ({ value: size, label: SIZE_NAMES[size], size })),
  ];
}
