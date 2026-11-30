import { convertToParamMap } from '@angular/router';
import {
  ideaGone,
  ideaGoneSentence,
  ideaViewQuery,
  readFilters,
  withoutIdeaGone,
} from './idea-filters';
import { IDEA_FIELDS, ideasBoard } from './testing';

const F = IDEA_FIELDS;
const area = (label: string) => F.area.options.find((each) => each.label === label)!.id;
const GONE_OPTION = '019aa0c0-0000-7000-8000-000000000999';
const params = (query: string) => {
  const search = new URLSearchParams(query);
  const map: Record<string, string[]> = {};
  for (const [key, value] of search) (map[key] ??= []).push(value);
  return convertToParamMap(map);
};

describe('readFilters, with a saved view open (views design, delivery B)', () => {
  const query = `stage=Parked&f-${F.area.id}=${GONE_OPTION}&f-${F.area.id}=${area('Planning')}`;

  it('drops a stage and an option the board does not know once the board arrives, without a view, as today', () => {
    expect(readFilters(params(query), ideasBoard())).toEqual({
      fields: { [F.area.id]: [area('Planning')] },
    });
  });

  it('keeps them with a view open, so a view never widens', () => {
    expect(readFilters(params(query), ideasBoard(), true)).toEqual({
      stage: ['Parked'],
      fields: { [F.area.id]: [GONE_OPTION, area('Planning')] },
    });
  });
});

describe('the gone values of an Ideas view', () => {
  const retired = ideasBoard({
    fields: Object.values(F).map((field) =>
      field.id === F.area.id
        ? {
            ...field,
            options: field.options.map((option) =>
              option.label === 'Billing' ? { ...option, retired: true } : option,
            ),
          }
        : field,
    ),
  });

  it('finds a stage, an option and a retired option the board no longer has; none before the board', () => {
    const filters = {
      stage: ['Parked', 'Being built'],
      fields: { [F.area.id]: [area('Billing'), area('Planning'), GONE_OPTION] },
    };
    expect(ideaGone(filters, null)).toEqual([]);
    expect(ideaGone(filters, retired)).toEqual([
      { key: 'stage', value: 'Parked' },
      { key: `f-${F.area.id}`, value: area('Billing') },
      { key: `f-${F.area.id}`, value: GONE_OPTION },
    ]);
    expect(withoutIdeaGone(filters, ideaGone(filters, retired))).toEqual({
      stage: ['Being built'],
      fields: { [F.area.id]: [area('Planning')] },
    });
  });

  it('says one gone stage in a whole sentence, anything else as "some of them", never a count', () => {
    expect(ideaGoneSentence({ stage: ['Parked'] }, [{ key: 'stage', value: 'Parked' }])).toBe(
      'Showing ideas where the stage is Parked, which no longer exists.',
    );
    expect(
      ideaGoneSentence({ stage: ['Parked'], health: ['at_risk'] }, [
        { key: 'stage', value: 'Parked' },
      ]),
    ).toBe(
      'Showing ideas matching your filters. Some of them name something that no longer exists.',
    );
  });

  it('keeps the filters as a view saves them: health, owner, stage, then fields; never the text', () => {
    expect(
      ideaViewQuery({
        text: 'tablet',
        fields: { [F.area.id]: [area('Planning')] },
        stage: ['Being built'],
        health: ['at_risk'],
      }),
    ).toBe(`health=at_risk&stage=Being+built&f-${F.area.id}=${area('Planning')}`);
  });
});
