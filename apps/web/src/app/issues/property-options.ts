import type { IssueType, PersonRef, Priority, Size, SprintList } from '@wilco/contracts';
import { PRIORITY_NAMES } from '../ui/atoms/priority-label';
import { SIZE_NAMES, SIZE_NONE } from '../ui/atoms/size-label';
import type { SelectOption } from '../ui/molecules/select';

/** What the Details rail's pickers offer, in order (issue-c-rail frames 04 to 06). Each option's label is the words its trigger's name says ("Assignee: Piotr", "Size: Large"). */
/** `face`, not the select's own `person`: the rail draws the option with its template; `you`: the reader, marked "(you)" in the list. */
export type PersonOption = SelectOption<string | null> & { face: PersonRef | null; you?: true };
export type TypeOption = SelectOption<string> & { type: IssueType };
export type SizeOption = SelectOption<Size | null> & { size: Size | null };
/** `name` is what the template draws, `active` adds the quiet "· active" after it; `label` says both. */
export type SprintOption = SelectOption<number | null> & { name: string; active: boolean };

const PRIORITIES: readonly Priority[] = ['highest', 'high', 'medium', 'low', 'lowest'];
const SIZES: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];

export function personOption(person: PersonRef): PersonOption {
  return { value: person.id, label: person.name, face: person };
}

/** The reader as an option: "Anna K. (you)" in the list, by name alone in the trigger. */
export function yourOption(person: PersonRef): PersonOption {
  return {
    ...personOption(person),
    label: $localize`${person.name}:name: (you)`,
    shownAs: person.name,
    you: true,
  };
}

/** Unassigned first (`unset`: an empty pill), then you (`me`, when you are among the people, marked "(you)" in the list), then the others in the order the store gives: the command menu's Assign order. */
export function assigneeOptions(people: readonly PersonRef[], me?: string | null): PersonOption[] {
  const you = people.filter((person) => person.id === me);
  return [
    { value: null, label: $localize`Unassigned`, face: null, unset: true },
    ...you.map((person) => yourOption(person)),
    ...people.filter((person) => person.id !== me).map(personOption),
  ];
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

/** None first (`unset`: an empty pill), then XS to XL. */
export function sizeOptions(): SizeOption[] {
  return [
    { value: null, label: SIZE_NONE, size: null, unset: true },
    ...SIZES.map((size) => ({ value: size, label: SIZE_NAMES[size], size })),
  ];
}

/** The running sprint's word after its name, one translation unit: the Details rail draws it quietly beside the name, and `sprintPlace` puts it in the label the trigger and the Move to menu are named by, so both say the same. */
export const SPRINT_ACTIVE = $localize`:@@sprintActive:· active`;
/** An ended sprint's word after its name, as "· active" is: a done issue's Details row and the Sprint pill of an address that keeps one (flow scan 2026-12-18). */
export const SPRINT_ENDED = $localize`:@@sprintEnded:· ended`;

/** The words of a sprint in a list of places: "Sprint 14 · active" for the running one (plan decision 30, the Move to menu says the same). */
export function sprintPlace(name: string, active: boolean): string {
  return active ? $localize`${name}:name: ${SPRINT_ACTIVE}:active:` : name;
}

export function sprintOption(name: string, number: number | null, active = false): SprintOption {
  return { value: number, label: sprintPlace(name, active), name, active };
}

/** Backlog first (the value null), then each open sprint in the sprints' order (sprint frame 17, plan decision 35). */
export function sprintOptions(list: SprintList): SprintOption[] {
  return [
    sprintOption($localize`Backlog`, null),
    ...list.sprints.map((sprint) =>
      sprintOption(sprint.name, sprint.number, sprint.state === 'active'),
    ),
  ];
}
