import {
  assigneeOptions,
  personOption,
  priorityOptions,
  sizeOptions,
  typeOption,
  typeOptions,
} from './property-options';
import { FLEET } from './testing';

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
});
