import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueListItem, Sprint } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import type { Moved } from './backlog-list';
import { SprintCard } from './sprint-card';
import { backlogItem, SPRINTS } from './testing';

const [ACTIVE, PLANNED] = SPRINTS.sprints as [Sprint, Sprint];

@Component({
  imports: [SprintCard],
  template: `<div>
    <app-sprint-card
      [sprint]="sprint()"
      [today]="today()"
      [previous]="previous()"
      [items]="items()"
      [sprints]="sprints"
      [canPlan]="canPlan()"
      [hasMore]="hasMore()"
      [projectKey]="'FLT'"
      [epics]="epics()"
      [filtered]="filtered()"
      [boardQuery]="boardQuery()"
      (moved)="moves.push($event)"
      (edit)="edited()"
      (end)="ends = ends + 1"
    />
  </div>`,
})
class Host {
  readonly sprints = SPRINTS.sprints;
  readonly sprint = signal<Sprint>(ACTIVE);
  readonly today = signal('2026-11-23');
  readonly previous = signal<Sprint | null>(null);
  readonly items = signal<IssueListItem[]>([backlogItem('FLT-501'), backlogItem('FLT-502')]);
  readonly canPlan = signal(true);
  readonly hasMore = signal(false);
  readonly epics = signal(false);
  readonly filtered = signal(false);
  readonly boardQuery = signal<Record<string, string | string[] | null>>({});
  readonly moves: Moved[] = [];
  edits = 0;
  ends = 0;
  /** Where focus was when the card asked for the dialog: the dialog returns focus there. */
  focusAtEdit: Element | null = null;
  edited(): void {
    this.edits += 1;
    this.focusAtEdit = document.activeElement;
  }
}

async function render(setup: (host: Host) => void = () => undefined) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  setup(fixture.componentInstance);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (each) => (each.getAttribute('aria-label') ?? text(each)) === name,
    );
  return { fixture, host: fixture.componentInstance, el, text, button };
}

describe('SprintCard', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it("shows an active sprint's name, the word active, its meter, the working days left and its goal", async () => {
    const { el, text } = await render();
    expect(text(el.querySelector('h3'))).toBe('Sprint 14');
    expect(text(el.querySelector('.state'))).toBe('active');
    expect(el.querySelector('app-sprint-meter')?.getAttribute('aria-label')).toBe(
      'Working day 6 of 9',
    );
    expect(text(el.querySelector('.days'))).toBe('4 working days left');
    expect(text(el.querySelector('.goal'))).toBe(ACTIVE.goal);
    // The active sprint shows no dates line, no tally and no begins line (sprint frame 01).
    expect(el.querySelector('.dates')).toBeNull();
    expect(el.querySelector('app-size-tally')).toBeNull();
  });

  it('says Last day on its last day, one working day otherwise in the singular', async () => {
    const last = await render((host) => host.today.set('2026-11-26'));
    expect(last.text(last.el.querySelector('.days'))).toBe('Last day');
    TestBed.resetTestingModule();
    const one = await render((host) => host.today.set('2026-11-25'));
    expect(one.text(one.el.querySelector('.days'))).toBe('2 working days left');
  });

  it("shows a planned sprint's dates, goal, tally and when it begins after the sprint before it", async () => {
    const { el, text } = await render((host) => {
      host.sprint.set(PLANNED);
      host.previous.set(ACTIVE);
    });
    expect(el.querySelector('.state')).toBeNull();
    expect(el.querySelector('app-sprint-meter')).toBeNull();
    expect(text(el.querySelector('.dates'))).toBe('Fri 27 Nov to Thu 10 Dec');
    expect(text(el.querySelector('.goal'))).toBe(PLANNED.goal);
    expect(el.querySelector('app-size-tally')?.getAttribute('aria-label')).toBe(
      'Sizes: small 2, medium 3, large 2, no size 1',
    );
    expect(text(el.querySelector('.begins'))).toBe('Begins when Sprint 14 ends on Thu 26 Nov');
  });

  it('says Begins on its day when no sprint runs before it', async () => {
    const { el, text } = await render((host) => host.sprint.set(PLANNED));
    expect(text(el.querySelector('.begins'))).toBe('Begins on Fri 27 Nov');
  });

  it('offers Edit sprint and End sprint now on the active sprint, Edit on a planned one, to a person who may plan', async () => {
    const { fixture, host, el, button } = await render();
    const more = button('More for Sprint 14') as HTMLButtonElement;
    more.click();
    await fixture.whenStable();
    const items = [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')];
    expect(items.map((item) => item.textContent?.trim())).toEqual([
      'Edit sprint',
      'End sprint now',
    ]);
    items[1]?.click();
    await fixture.whenStable();
    await Promise.resolve();
    expect(host.ends).toBe(1);
    host.sprint.set(PLANNED);
    await fixture.whenStable();
    expect(button('More for Sprint 15')).toBeUndefined();
    button('Edit Sprint 15')?.click();
    expect(host.edits).toBe(1);
    host.canPlan.set(false);
    await fixture.whenStable();
    expect(el.querySelector('.head button')).toBeNull();
  });

  it('asks for the edit dialog only once the menu has put focus back on More, so the dialog returns it there', async () => {
    const { fixture, host, button } = await render();
    const more = button('More for Sprint 14') as HTMLButtonElement;
    more.focus();
    more.click();
    await fixture.whenStable();
    const edit = [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')][0];
    edit?.focus();
    edit?.click();
    await Promise.resolve();
    expect(host.edits).toBe(1);
    expect(host.focusAtEdit).toBe(more);
  });

  it("shows the empty sprint's drop sentence and no tally", async () => {
    const { el, text } = await render((host) => {
      host.sprint.set({ ...PLANNED, tally: { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 } });
      host.items.set([]);
    });
    expect(text(el.querySelector('.drop'))).toBe('Drop issues here, or use Move to on an issue.');
    expect(el.querySelector('app-size-tally [role="img"], app-size-tally[role="img"]')).toBeNull();
  });

  it('shows a 60-character name and a 200-character goal whole', async () => {
    const name = 'Sprint 15: tachograph reviews and Lagerverwaltungssoftware 2';
    const goal = 'x'.repeat(200);
    const { el, text } = await render((host) => host.sprint.set({ ...ACTIVE, name, goal }));
    expect(text(el.querySelector('h3'))).toBe(name);
    expect(text(el.querySelector('.goal'))).toBe(goal);
    expect(declared(el.querySelector('h3') as Element, 'overflow-wrap')).toBe('anywhere');
    expect(declared(el.querySelector('.goal') as Element, 'text-overflow')).toBe('');
  });

  it('folds the active sprint to its header with Open board (plan P2B decision 33)', async () => {
    const { el, text } = await render((each) => each.hasMore.set(true));
    expect(el.querySelectorAll('li')).toHaveLength(0);
    expect(el.textContent).not.toContain('Show more');
    expect(el.textContent).not.toContain('Drop issues here');
    const open = [...el.querySelectorAll('a')].find((a) => text(a) === 'Open board');
    expect(open?.getAttribute('href')).toBe('/projects/FLT/board?scope=sprint');
    // The header stays whole: name, active, meter, days left, goal, More; the list sits under it (a lane of the page's drag: the whole card lights and previews the row), and the head keeps the one column.
    expect(text(el.querySelector('h3'))).toBe('Sprint 14');
    const folded = el.querySelector('ul.rows') as Element;
    // The last declaration that applies wins.
    const last = (node: Element, property: string) => declared(node, property).split(' | ').at(-1);
    expect(last(folded, 'grid-row')).toBe('2');
    expect(folded.getAttribute('data-zone')).toBe(String(ACTIVE.number));
    expect(folded.closest('[data-lane]')).not.toBeNull();
    expect(last(el.querySelector('.head') as Element, 'grid-column')).toBe('1');
    expect(el.querySelector('app-sprint-meter')).not.toBeNull();
    TestBed.resetTestingModule();
    const planned = await render((each) => each.sprint.set(PLANNED));
    expect(planned.el.querySelectorAll('li[data-key]')).toHaveLength(2);
    expect(planned.el.textContent).not.toContain('Open board');
  });

  it('names its list by its heading, and puts focus on a row it holds or on its heading', async () => {
    const { fixture, el } = await render((host) => host.sprint.set(PLANNED));
    const heading = el.querySelector('h3') as HTMLElement;
    expect(el.querySelector('ul')?.getAttribute('aria-labelledby')).toBe(heading.id);
    const card = fixture.debugElement.children[0]?.children[0]?.componentInstance as SprintCard;
    expect(card.focusRow('FLT-502', 'handle')).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move FLT-502');
    card.focusHeading();
    expect(document.activeElement).toBe(heading);
    // Its ring shows, as the pane headings' does.
    expect(declared(heading, 'outline')).toBe('var(--focus-ring)');
  });

  // Epics plan task 2.4: a sprint row names its epic by the tag with its name hidden, after the title; the title keeps the room. Since 2026-12-05 the tag follows the title's last word, inside it, so it never takes a line of its own.
  it('draws a row’s epic as its tag with the name hidden after the title', async () => {
    const driver = {
      key: 'FLT-180',
      title: 'Driver app works offline in tunnels and car parks',
      color: 'violet',
    } as const;
    const { el } = await render((host) => {
      host.sprint.set(PLANNED);
      host.epics.set(true);
      host.items.set([backlogItem('FLT-501', { parent: driver }), backlogItem('FLT-502')]);
    });
    const tags = [...el.querySelectorAll('li[data-key] .title-cell app-epic-tag')];
    expect(
      tags.map((tag) => [
        tag.closest('li')?.getAttribute('data-key'),
        tag.getAttribute('data-name'),
        tag.parentElement?.classList.contains('title'),
      ]),
    ).toEqual([['FLT-501', 'hidden', true]]);
  });

  describe('under a filter (filters design, "One list and the sprints under a filter")', () => {
    const empty = (host: Host) => {
      host.sprint.set(PLANNED);
      host.items.set([]);
      host.filtered.set(true);
    };

    it('says "Nothing matches these filters." in place of the drop sentence, for a person who may plan', async () => {
      const { el, text } = await render(empty);
      expect(text(el.querySelector('.drop'))).toBe('Nothing matches these filters.');
      expect(el.textContent).not.toContain('Drop issues here');
    });

    it('says it to a person who may not plan too (a Viewer, an archived project), where unfiltered the card says nothing', async () => {
      const { el, text } = await render((host) => {
        empty(host);
        host.canPlan.set(false);
      });
      expect(text(el.querySelector('.drop'))).toBe('Nothing matches these filters.');
      TestBed.resetTestingModule();
      const unfiltered = await render((host) => {
        empty(host);
        host.canPlan.set(false);
        host.filtered.set(false);
      });
      expect(unfiltered.el.querySelector('.drop')).toBeNull();
    });

    it('keeps the head and the foot the sprint’s: its dates, goal and tally are not filtered', async () => {
      const { el, text } = await render(empty);
      expect(text(el.querySelector('.dates'))).toBe('Fri 27 Nov to Thu 10 Dec');
      expect(text(el.querySelector('.goal'))).toBe(PLANNED.goal);
      expect(el.querySelector('app-size-tally')).not.toBeNull();
    });

    it('never says it on the folded active sprint, whose Open board carries exactly the board’s keys of the filter', async () => {
      const { el, text } = await render((host) => {
        host.filtered.set(true);
        host.boardQuery.set({
          text: 'offline',
          type: ['Bug'],
          assignee: ['me'],
          priority: null,
          label: ['depot'],
          epic: ['FLT-180'],
        });
      });
      expect(el.querySelector('.drop')).toBeNull();
      const open = [...el.querySelectorAll('a')].find((a) => text(a) === 'Open board');
      expect(open?.getAttribute('href')).toBe(
        '/projects/FLT/board?scope=sprint&text=offline&type=Bug&assignee=me&label=depot&epic=FLT-180',
      );
    });
  });
});
