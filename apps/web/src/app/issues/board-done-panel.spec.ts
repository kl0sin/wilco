import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { BoardCard, BoardScope, ProjectDetail } from '@wilco/contracts';
import { cardMoves, lanesOf, type CardMove } from './board';
import { BoardDonePanel } from './board-done-panel';
import { BOARD, FLEET } from './testing';

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

@Component({
  imports: [BoardDonePanel],
  template: `<app-board-done-panel
    [statuses]="statuses()"
    [cards]="cards()"
    [more]="more()"
    [scope]="scope()"
    [projectKey]="'FLT'"
    [canMove]="canMove()"
    [filtered]="filtered()"
    [movesOf]="movesOf"
    (picked)="picked.push($event)"
  />`,
})
class Host {
  readonly statuses = signal(lanesOf(FLEET).done);
  readonly cards = signal<readonly BoardCard[]>(BOARD.done);
  readonly more = signal(false);
  readonly scope = signal<BoardScope>('sprint');
  readonly canMove = signal(false);
  readonly filtered = signal(false);
  readonly movesOf = (card: BoardCard): readonly CardMove[] =>
    cardMoves(FLEET, 'sprint', card, [card], true);
  readonly picked: { card: BoardCard; move: CardMove }[] = [];
}

async function render(change: (host: Host) => void = () => undefined) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  change(fixture.componentInstance);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el };
}

describe('BoardDonePanel', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('shows a section per done status with its cards’ resolution', async () => {
    const { el } = await render();
    expect([...el.querySelectorAll('h2')].map(words)).toEqual(['Done', 'Closed']);
    const rows = [...el.querySelectorAll('li')].map(words);
    expect(rows).toEqual([
      "FLT-503 Assigned to Anna K. Store photos in the app's private folder",
      'FLT-516 Duplicate Assigned to Piotr Driver app crashes on a missing route',
      "FLT-517 Won't do Assigned to Tom R. Old export button in the settings",
    ]);
    expect(el.querySelector('li a')?.getAttribute('href')).toBe('/issues/FLT-503');
    expect(el.querySelector('aside')?.getAttribute('aria-label')).toBe('Done issues');
  });

  it('says "Done in the last 14 days" on the Kanban view only', async () => {
    const sprint = await render();
    expect(sprint.el.textContent).not.toContain('Done in the last 14 days');
    TestBed.resetTestingModule();
    const open = await render((host) => host.scope.set('open'));
    expect(words(open.el.querySelector('.lead'))).toBe('Done in the last 14 days');
  });

  it('links All done issues to the issue list filtered to the done statuses when there are more', async () => {
    const none = await render();
    expect(none.el.textContent).not.toContain('All done issues');
    TestBed.resetTestingModule();
    const { el } = await render((host) => host.more.set(true));
    const link = [...el.querySelectorAll('a')].find((a) => words(a) === 'All done issues');
    expect(link?.getAttribute('href')).toBe('/projects/FLT?status=Done&status=Closed');
    // A project of the simple template has one done status.
    TestBed.resetTestingModule();
    const simple: ProjectDetail = {
      ...FLEET,
      statuses: FLEET.statuses.filter((s) => s.name !== 'Closed'),
    };
    const one = await render((host) => {
      host.more.set(true);
      host.statuses.set(lanesOf(simple).done);
    });
    expect(
      [...one.el.querySelectorAll('a')]
        .find((a) => words(a) === 'All done issues')
        ?.getAttribute('href'),
    ).toBe('/projects/FLT?status=Done');
  });

  it('says "No cards." in a section without cards', async () => {
    const { el } = await render((host) => host.cards.set(BOARD.done.slice(0, 1)));
    expect(words(el.querySelectorAll('section')[1]?.querySelector('.none'))).toBe('No cards.');
  });

  it('shows only the sections with matching issues while filters are on (board-c-states frame 10)', async () => {
    const { el } = await render((host) => {
      host.cards.set(BOARD.done.slice(0, 1));
      host.filtered.set(true);
    });
    expect([...el.querySelectorAll('h2')].map(words)).toEqual(['Done']);
    expect(el.querySelector('.none')).toBeNull();
  });

  it('names each section once: the region by its heading, the list without a second name', async () => {
    const { el } = await render();
    const section = el.querySelector('section');
    expect(section?.getAttribute('aria-labelledby')).toBe(section?.querySelector('h2')?.id);
    expect(el.querySelector('ul')?.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('gives each row a handle and the moves it is given to a person who may move it, and none otherwise', async () => {
    const reader = await render();
    expect(reader.el.querySelector('button')).toBeNull();
    TestBed.resetTestingModule();
    const { el, fixture } = await render((host) => host.canMove.set(true));
    const handles = [...el.querySelectorAll<HTMLButtonElement>('li button')];
    expect(handles.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Move FLT-503',
      'Move FLT-516',
      'Move FLT-517',
    ]);
    handles[1]?.click();
    await fixture.whenStable();
    const items = [...document.querySelectorAll('[role="menuitem"]')];
    expect(items.map(words)).toEqual([
      'To do',
      'Reopened',
      'In progress',
      'Code review',
      'Ready for QA',
      'In QA',
      'Done',
    ]);
    (items[1] as HTMLElement).click();
    await fixture.whenStable();
    expect(fixture.componentInstance.picked.map((p) => [p.card.key, p.move.kind])).toEqual([
      ['FLT-516', 'status'],
    ]);
  });
});
