import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { convertToParamMap } from '@angular/router';
import { IdeasShowing } from './ideas-showing';
import { IDEA_FIELDS, IDEA_PEOPLE, STAGES, ideasBoard } from './testing';
import {
  barFields,
  filterParams,
  hasFilters,
  moreFilters,
  readFilters,
  showingSentence,
} from './idea-filters';

const F = IDEA_FIELDS;
const board = ideasBoard();
const option = (field: (typeof F)[keyof typeof F], label: string) =>
  field.options.find((each) => each.label === label)!.id;
const query = (pairs: Record<string, string | string[]>) => convertToParamMap(pairs);
const said = (pairs: Record<string, string | string[]>) =>
  showingSentence(
    readFilters(query(pairs), board),
    board,
    new Map([[IDEA_PEOPLE.tom.id, 'Tom R.']]),
  );

describe('the Ideas filters of the address', () => {
  it('reads text, health, owner, stage and f-<field id>, OR within one, and drops unknown keys and values', () => {
    const filters = readFilters(
      query({
        text: '  shift ',
        health: ['at_risk', 'none', 'sideways'],
        owner: [IDEA_PEOPLE.jan.id, 'none', 'nobody-at-all'],
        stage: ['Being built', 'Somewhere'],
        [`f-${F.area.id}`]: [option(F.area, 'Billing'), 'not-an-option'],
        [`f-${F.goal.id}`]: 'anything',
        'f-019aa0c0-0000-7000-8000-000000009999': 'none',
        sort: 'title',
      }),
      board,
    );
    expect(filters).toEqual({
      text: 'shift',
      health: ['at_risk', 'none'],
      owner: [IDEA_PEOPLE.jan.id, 'none'],
      stage: ['Being built'],
      fields: { [F.area.id]: [option(F.area, 'Billing')] },
    });
  });

  it('keeps the address as it is while the board is on its way, so a link keeps its filters', () => {
    const filters = readFilters(query({ stage: 'Being built', [`f-${F.area.id}`]: 'x' }), null);
    expect(filters).toEqual({ stage: ['Being built'], fields: { [F.area.id]: ['x'] } });
  });

  it('writes repeated keys, empty ones left out, and says whether any filter is on', () => {
    const filters = { health: ['at_risk' as const], fields: { [F.area.id]: ['a', 'b'] } };
    expect(filterParams(filters)).toEqual({
      text: null,
      health: ['at_risk'],
      owner: null,
      stage: null,
      [`f-${F.area.id}`]: ['a', 'b'],
    });
    expect([hasFilters({}), hasFilters({ text: 'x' }), hasFilters(filters)]).toEqual([
      false,
      true,
      true,
    ]);
  });
});

describe('the bar’s fields and More', () => {
  it('holds the shown list fields in column order, then Area and Customer segments, three at most; scales wait in More', () => {
    expect(barFields(board).map((field) => field.name)).toEqual([
      'Horizon',
      'Area',
      'Customer segments',
    ]);
    const shown = ideasBoard({
      view: { ...board.view, columns: [`field:${F.category.id}`, ...board.view.columns] },
    });
    expect(barFields(shown).map((field) => field.name)).toEqual(['Category', 'Horizon', 'Area']);
  });

  it('offers Stage and the board’s other select, multi-select and person fields under More', () => {
    expect(moreFilters(board).map((each) => each.label)).toEqual([
      'Stage',
      'Impact',
      'Effort',
      'Category',
      'Confidence',
      'Customers',
    ]);
  });
});

describe('the Showing line', () => {
  it('says what is shown in words, never a number', () => {
    expect([
      said({}),
      said({ [`f-${F.area.id}`]: option(F.area, 'Billing') }),
      said({ [`f-${F.horizon.id}`]: option(F.horizon, 'Now') }),
      said({ health: 'at_risk' }),
      said({ owner: IDEA_PEOPLE.tom.id }),
      said({ [`f-${F.segments.id}`]: option(F.segments, 'Pharma') }),
      said({ health: 'at_risk', owner: IDEA_PEOPLE.tom.id }),
      said({ health: ['at_risk', 'off_track'] }),
    ]).toEqual([
      'Showing all ideas.',
      'Showing ideas in Billing.',
      'Showing ideas placed in Now.',
      'Showing ideas that are at risk.',
      'Showing the ideas Tom R. owns.',
      'Showing ideas for Pharma.',
      'Showing ideas by your filters.',
      'Showing ideas by your filters.',
    ]);
  });

  it('words the cases the design leaves to the prototype', () => {
    expect([
      said({ text: 'signal' }),
      said({ text: 'signal', health: 'at_risk' }),
      said({ [`f-${F.horizon.id}`]: 'none' }),
      said({ health: 'none' }),
      said({ owner: 'none' }),
      said({ stage: STAGES.delivery.name }),
      said({ [`f-${F.category.id}`]: option(F.category, 'Quick win') }),
      said({ [`f-${F.area.id}`]: 'none' }),
    ]).toEqual([
      'Showing ideas that mention “signal”.',
      'Showing ideas by your filters.',
      'Showing ideas placed nowhere yet.',
      'Showing ideas with no update yet.',
      'Showing the ideas nobody owns.',
      'Showing ideas where the stage is Being built.',
      'Showing ideas where category is Quick win.',
      'Showing ideas with no area.',
    ]);
  });
});

@Component({
  imports: [IdeasShowing],
  template: `
    <app-ideas-showing
      [text]="text"
      [mine]="mine()"
      [onBoard]="onBoard()"
      (resetView)="said.push('reset')"
      (makeDefault)="said.push('default')"
    />
  `,
})
class Line {
  readonly text = 'Showing all ideas.';
  readonly mine = signal(false);
  readonly onBoard = signal(true);
  readonly said: string[] = [];
}

describe('the view’s line on the Showing line', () => {
  async function line(mine: boolean, onBoard: boolean) {
    const fixture = TestBed.createComponent(Line);
    fixture.componentInstance.mine.set(mine);
    fixture.componentInstance.onBoard.set(onBoard);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = (name: string) =>
      [...el.querySelectorAll('button')].find((each) => each.textContent?.trim() === name);
    return { el, button, said: fixture.componentInstance.said };
  }

  it('is not drawn while the person has no view of their own, even one equal to the board’s', async () => {
    const { el } = await line(false, true);
    expect(el.textContent).not.toContain('Your view.');
    expect(el.querySelectorAll('button').length).toBe(0);
  });

  it('says “Your view.” in the line, with Reset to the board’s and Make this the board’s default as quiet words', async () => {
    const { el, button, said } = await line(true, true);
    const view = el.querySelector('.summary .view');
    expect(view?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Your view. Reset to the board’s Make this the board’s default',
    );
    button('Reset to the board’s')!.click();
    button('Make this the board’s default')!.click();
    expect(said).toEqual(['reset', 'default']);
  });

  it('gives a reader not on the board their own view back, never the board’s default', async () => {
    const { button } = await line(true, false);
    expect(button('Reset to the board’s')).toBeDefined();
    expect(button('Make this the board’s default')).toBeUndefined();
  });
});
