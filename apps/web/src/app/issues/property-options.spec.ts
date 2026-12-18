import {
  assigneeOptions,
  personOption,
  priorityOptions,
  SPRINT_ACTIVE,
  sizeOptions,
  sprintOptions,
  sprintPlace,
  typeOption,
  typeOptions,
} from './property-options';
import { FLEET, SPRINTS } from './testing';

const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const TOM = { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Tom R.', image: null };

describe('property options', () => {
  it('puts Unassigned first and keeps the people’s order', () => {
    expect(
      assigneeOptions([TOM, PIOTR]).map(({ value, label, face }) => [value, label, face]),
    ).toEqual([
      [null, 'Unassigned', null],
      [TOM.id, 'Tom R.', TOM],
      [PIOTR.id, 'Piotr', PIOTR],
    ]);
    expect(assigneeOptions([]).map((option) => option.label)).toEqual(['Unassigned']);
  });

  it('puts you after Unassigned, as the command menu’s Assign does, then the others in their order (flow scan 2026-12-18)', () => {
    expect(assigneeOptions([TOM, PIOTR], PIOTR.id).map(({ value }) => value)).toEqual([
      null,
      PIOTR.id,
      TOM.id,
    ]);
    // Someone who cannot be assigned here is not added.
    expect(assigneeOptions([TOM], PIOTR.id).map(({ value }) => value)).toEqual([null, TOM.id]);
  });

  it('lists the five priorities from highest', () => {
    expect(priorityOptions().map(({ value, label }) => [value, label])).toEqual([
      ['highest', 'Highest'],
      ['high', 'High'],
      ['medium', 'Medium'],
      ['low', 'Low'],
      ['lowest', 'Lowest'],
    ]);
  });

  it('puts None first among the sizes', () => {
    expect(sizeOptions().map(({ value, label }) => [value, label])).toEqual([
      [null, 'None'],
      ['XS', 'Extra small'],
      ['S', 'Small'],
      ['M', 'Medium'],
      ['L', 'Large'],
      ['XL', 'Extra large'],
    ]);
  });

  it('labels every option with the words the trigger’s name uses', () => {
    // The trigger is named "<Field>: <label>", so an option and the value it becomes say the same words.
    const [bug] = typeOptions(FLEET.types).filter((option) => option.type.name === 'Bug');
    expect([
      bug?.label,
      typeOptions(FLEET.types).map((option) => option.value),
      personOption(PIOTR),
      typeOption({ id: 'gone', name: 'Story', icon: 'task', level: 'standard' }).label,
    ]).toEqual([
      'Bug',
      FLEET.types.map((type) => type.id),
      { value: PIOTR.id, label: 'Piotr', face: PIOTR },
      'Story',
    ]);
  });

  it('offers the backlog first, then the open sprints with the running one marked', () => {
    // The label names the option and drives type-ahead (sprint frame 17); `active` lets the template draw "· active" quietly.
    expect(
      sprintOptions(SPRINTS).map(({ value, label, name, active }) => [value, label, name, active]),
    ).toEqual([
      [null, 'Backlog', 'Backlog', false],
      [14, 'Sprint 14 · active', 'Sprint 14', true],
      [15, 'Sprint 15', 'Sprint 15', false],
    ]);
    expect(sprintOptions({ ...SPRINTS, sprints: [] }).map((option) => option.label)).toEqual([
      'Backlog',
    ]);
  });

  it('words the running sprint from one translation unit, which the rail draws quietly too', () => {
    // The rail draws the name and SPRINT_ACTIVE apart; the label the trigger is named by must use the same words.
    expect([
      SPRINT_ACTIVE,
      sprintPlace('Sprint 14', true),
      sprintPlace('Sprint 15', false),
    ]).toEqual(['· active', `Sprint 14 ${SPRINT_ACTIVE}`, 'Sprint 15']);
  });
});
