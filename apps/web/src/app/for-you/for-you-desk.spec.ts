import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ForYou, ForYouItem } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
import { ForYouDesk, walkOrder } from './for-you-desk';
import {
  FY_ANNA,
  FY_COMING,
  FY_NOTHING_COMING,
  FY_NOW,
  FY_NO_WORK,
  FY_WORK,
  fyAt,
  fyItem,
  fyMonday,
} from './testing';

@Component({
  imports: [ForYouDesk],
  template: `<app-for-you-desk
    [read]="read()"
    [me]="me"
    [peek]="null"
    [touched]="touched"
    [said]="said"
    [statusNow]="statusNow"
    [showAll]="showAll()"
    [narrow]="narrow()"
    [placeOf]="placeOf"
    (showAllNext)="showAll.set(true)"
  />`,
})
class Host {
  readonly read = input.required<ForYou>();
  readonly narrow = input(false);
  readonly showAll = signal(false);
  protected readonly me = FY_ANNA.id;
  protected readonly touched = new Map<string, string | null>();
  protected readonly said = new Map<string, string>();
  protected readonly statusNow = new Map<string, { name: string; color: string }>();
  protected readonly placeOf = () => null;
}

async function render(read: ForYou, narrow = false) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: NOW, useValue: () => FY_NOW }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('read', read);
  fixture.componentRef.setInput('narrow', narrow);
  await fixture.whenStable();
  return { desk: fixture.nativeElement as HTMLElement, fixture };
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const groups = (desk: HTMLElement) =>
  [...desk.querySelectorAll('tbody[aria-labelledby]')].map((body) =>
    words(desk.querySelector(`#${body.getAttribute('aria-labelledby')}`)),
  );
const keysOf = (body: Element | null) =>
  [...(body?.querySelectorAll('tr[data-for-you]') ?? [])].map(
    (row) => (row as HTMLElement).dataset['forYou'],
  );
const body = (desk: HTMLElement, id: string) =>
  desk.querySelector(`tbody[aria-labelledby="${id}"]`);

/** `count` rows of Next. */
const moreNext = (count: number): ForYouItem[] =>
  Array.from({ length: count }, (_, index) =>
    fyItem(`DPF-${1100 + index}`, `Bay check ${index + 1}`, [], {
      at: fyAt(20, 9, index),
      opened: true,
      since: fyAt(20, 9, index),
      status: 'todo',
    }),
  );

describe('ForYouDesk (2026-12-21 For you home design, "The desk")', () => {
  it('draws one table: a hidden caption, the five column names, each group a row group named by its heading, in the design’s order', async () => {
    const { desk } = await render(fyMonday());
    expect(desk.querySelectorAll('table').length).toBe(1);
    expect(desk.querySelector('.wl-card > table')).not.toBeNull();
    const caption = desk.querySelector('caption');
    expect([words(caption), caption?.classList.contains('tw:sr-only')]).toEqual([
      'What needs you and your work',
      true,
    ]);
    const heads = [...desk.querySelectorAll('thead th')];
    expect(heads.map((th) => [words(th), th.getAttribute('scope')])).toEqual([
      ['Status', 'col'],
      ['Issue', 'col'],
      ['Where it stands', 'col'],
      ['Plan', 'col'],
      ['Last move', 'col'],
    ]);
    expect(groups(desk)).toEqual([
      'Needs you',
      'In progress',
      'Next',
      'Waiting on someone else',
      'Blocked',
      'Done lately',
      'Moved on what you follow',
    ]);
    const heading = desk.querySelector('#wl-fy-needs');
    expect([heading?.tagName, heading?.closest('th')?.getAttribute('scope')]).toEqual([
      'H2',
      'colgroup',
    ]);
    expect(heading?.closest('th')?.getAttribute('colspan')).toBe('5');
    expect(keysOf(body(desk, 'wl-fy-progress'))).toEqual(['DSP-216', 'IDEA-7']);
    // Done lately and Moved have the quiet heading.
    const quiet = [...desk.querySelectorAll('tr.group.quiet h2')].map((h2) => h2.id);
    expect(quiet).toEqual(['wl-fy-done', 'wl-fy-follow']);
    // Explicit roles keep the table a table where the narrow desk stacks its cells.
    expect(desk.querySelector('table')?.getAttribute('role')).toBe('table');
    expect(body(desk, 'wl-fy-next')?.getAttribute('role')).toBe('rowgroup');
  });

  it('always draws Needs you, saying "Nothing new since your last look." with no rows', async () => {
    const { desk } = await render(fyMonday({ needs: [] }));
    const needs = body(desk, 'wl-fy-needs');
    expect(keysOf(needs)).toEqual([]);
    expect(words(needs?.querySelector('.note'))).toBe('Nothing new since your last look.');
    expect(needs?.querySelector('.note')?.closest('td')?.getAttribute('colspan')).toBe('5');
  });

  it('leaves out an empty group', async () => {
    const { desk } = await render(
      fyMonday({ follow: [], work: { ...FY_WORK, waiting: [], blocked: [], done: [] } }),
    );
    expect(groups(desk)).toEqual(['Needs you', 'In progress', 'Next']);
    // A read without work or coming draws them as empty.
    const bare: ForYou = { ...fyMonday(), work: undefined, coming: undefined };
    const { desk: plain } = await render(bare);
    expect(groups(plain)).toEqual(['Needs you', 'Moved on what you follow']);
  });

  it('draws four rows of Next, then Show all your next work, which shows the rest and puts focus on the fifth row', async () => {
    const next = moreNext(6);
    const { desk, fixture } = await render(fyMonday({ work: { ...FY_NO_WORK, next } }));
    const rows = () => keysOf(body(desk, 'wl-fy-next'));
    expect(rows()).toEqual(next.slice(0, 4).map((item) => item.issue.key));
    const more = desk.querySelector('button.show-all') as HTMLButtonElement;
    expect([words(more), more.closest('tbody')?.getAttribute('aria-labelledby')]).toEqual([
      'Show all your next work',
      'wl-fy-next',
    ]);
    more.click();
    await fixture.whenStable();
    expect(rows()).toEqual(next.map((item) => item.issue.key));
    expect(desk.querySelector('button.show-all')).toBeNull();
    const fifth = desk.querySelector(`tr[data-for-you="${next[4]!.issue.key}"] a.title`);
    expect(document.activeElement).toBe(fifth);
    // The rest arrive with the rows' first-draw fade; no height moves.
    expect(fifth?.closest('tr')?.classList.contains('wl-fade-in')).toBe(true);
  });

  it('draws no Show all with four rows of Next', async () => {
    const { desk } = await render(fyMonday({ work: { ...FY_NO_WORK, next: moreNext(4) } }));
    expect(keysOf(body(desk, 'wl-fy-next')).length).toBe(4);
    expect(desk.querySelector('button.show-all')).toBeNull();
  });

  it('draws the strip under Needs you when narrow, and nowhere with nothing coming', async () => {
    const { desk: wide } = await render(fyMonday());
    expect(wide.querySelector('app-coming-strip')).toBeNull();
    const { desk } = await render(fyMonday(), true);
    const strip = desk.querySelector('app-coming-strip');
    expect(strip?.classList.contains('narrow')).toBe(true);
    const bodies = [...desk.querySelectorAll('tbody')];
    const at = bodies.findIndex((each) => each.contains(strip));
    expect(bodies[at - 1]?.getAttribute('aria-labelledby')).toBe('wl-fy-needs');
    expect(bodies[at + 1]?.getAttribute('aria-labelledby')).toBe('wl-fy-progress');
    expect(strip?.closest('td')?.getAttribute('colspan')).toBe('5');
    const { desk: none } = await render(fyMonday({ coming: FY_NOTHING_COMING }), true);
    expect(none.querySelector('app-coming-strip')).toBeNull();
    expect(FY_COMING.sprints.length).toBeGreaterThan(0);
  });

  it('says more is in each project’s Issues once when a group was cut', async () => {
    const { desk } = await render(fyMonday({ older: { needs: true, follow: true, work: true } }));
    const notes = [...desk.querySelectorAll('.note')].map((note) => [
      note.closest('tbody')?.getAttribute('aria-labelledby'),
      words(note),
    ]);
    expect(notes).toEqual([
      ['wl-fy-needs', "Older moves are in each issue's Activity."],
      ['wl-fy-done', "More is in each project's Issues."],
      ['wl-fy-follow', "Older moves are in each issue's Activity."],
    ]);
  });

  it('has no digit in its headings, its notes or Show all', async () => {
    const { desk } = await render(
      fyMonday({
        work: { ...FY_WORK, next: moreNext(9) },
        older: { needs: true, follow: true, work: true },
      }),
    );
    const said = [...desk.querySelectorAll('thead, tr.group, .note, button.show-all, caption')];
    expect(said.length).toBeGreaterThan(8);
    for (const part of said) expect(words(part)).not.toMatch(/\d/);
  });
});

describe('walkOrder', () => {
  it('walks Needs you, In progress, Next as drawn, Waiting, Blocked, Done lately, then Moved', () => {
    const read = fyMonday({ work: { ...FY_WORK, next: moreNext(6) } });
    const needs = read.needs.map((item) => item.issue.key);
    const follow = read.follow.map((item) => item.issue.key);
    const next = moreNext(6).map((item) => item.issue.key);
    expect(walkOrder(read, false)).toEqual([
      ...needs,
      'DSP-216',
      'IDEA-7',
      ...next.slice(0, 4),
      'DSP-210',
      'DSP-215',
      'DSP-239',
      ...follow,
    ]);
    expect(walkOrder(read, true)).toEqual([
      ...needs,
      'DSP-216',
      'IDEA-7',
      ...next,
      'DSP-210',
      'DSP-215',
      'DSP-239',
      ...follow,
    ]);
    expect(walkOrder({ ...read, work: undefined }, false)).toEqual([...needs, ...follow]);
  });
});
