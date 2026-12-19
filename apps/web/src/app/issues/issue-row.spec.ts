import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ForYouItem, IssueListItem, RequestClock } from '@wilco/contracts';
import { fyAct, fyItem, FY_PIOTR } from '../for-you/testing';
import { FOOT_LINES } from '../session/for-you.client';
import { NOW } from '../ui/format/now';
import { declared } from '../ui/atoms/testing';
import { IssueRow, rowSeed } from './issue-row';
import { FLEET, fleetIssue, listItem, status } from './testing';

const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };

/** As IssueList draws it: the row's cells inside an li of the list. */
@Component({
  imports: [IssueRow],
  template: `<ul>
    <li><app-issue-row [item]="item()" /></li>
  </ul>`,
})
class Host {
  readonly item = input.required<IssueListItem>();
}

async function render(item: IssueListItem, lines?: ReadonlyMap<string, ForYouItem>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NOW, useValue: () => new Date(2026, 10, 30, 9, 40) },
      ...(lines ? [{ provide: FOOT_LINES, useValue: signal(lines) }] : []),
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('item', item);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const link = el.querySelector('a') as HTMLAnchorElement;
  /** What each element the link is described by says: its text, or the name of the image in it, leaving out what is aria-hidden (as the description is computed). */
  const said = (node: Node): string => {
    if (node instanceof Text) return node.data;
    if (!(node instanceof Element)) return '';
    if (node.getAttribute('aria-hidden') === 'true') return '';
    if (node.getAttribute('role') === 'img') return node.getAttribute('aria-label') ?? '';
    return [...node.childNodes].map(said).join('');
  };
  const description = () =>
    (link.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id))
      .map((cell) => (cell ? said(cell) : '').replace(/\s+/g, ' ').trim());
  return { el, link, description };
}

describe('IssueRow: the foot line (For you plan, task 5.2)', () => {
  const asked = (more: Partial<Pick<ForYouItem, 'opened'>> = {}) =>
    new Map([
      [
        'FLT-449',
        fyItem(
          'FLT-449',
          'Sign-in loop',
          [fyAct('mentioned', FY_PIOTR, new Date(2026, 10, 30, 8, 52).toISOString())],
          more,
        ),
      ],
    ]);

  it('says what needs the person on a second line under the title, out of the link’s name and in its description', async () => {
    const { el, link, description } = await render(listItem(fleetIssue()), asked());
    const foot = el.querySelector('app-foot-line');
    expect(foot?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Mentioned you · Piotr · 08:52');
    expect(foot?.querySelector('b')?.textContent).toBe('Mentioned you');
    expect(link.contains(foot)).toBe(false);
    expect(foot?.querySelector('app-face')).toBeNull();
    expect(description().at(-1)).toBe('Mentioned you · Piotr · 08:52');
  });

  it('draws none for what was opened, for another issue, or outside the views that read it', async () => {
    expect(
      (await render(listItem(fleetIssue()), asked({ opened: true }))).el.querySelector(
        'app-foot-line',
      ),
    ).toBeNull();
    TestBed.resetTestingModule();
    const other = listItem(fleetIssue({ key: 'FLT-450' }));
    expect((await render(other, asked())).el.querySelector('app-foot-line')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render(listItem(fleetIssue()))).el.querySelector('app-foot-line')).toBeNull();
  });
});

describe('IssueRow', () => {
  // Issue preview plan, task 2a.5: only a list that opens the preview marks its rows.
  it('marks no opener and no current row unless its list asks', async () => {
    const { link } = await render(listItem(fleetIssue()));
    expect([link.hasAttribute('data-peek'), link.hasAttribute('aria-current')]).toEqual([
      false,
      false,
    ]);
  });
  it("names the row's link by its key and title", async () => {
    const { link } = await render(listItem(fleetIssue()));
    expect([link.textContent?.replace(/\s+/g, ' ').trim(), link.getAttribute('href')]).toEqual([
      'FLT-449 Sign-in loop with single sign-on',
      '/issues/FLT-449',
    ]);
    expect(link.querySelector('app-issue-key')?.getAttribute('data-size')).toBe('sm');
  });

  it('describes the link by its status, priority, size and assignee', async () => {
    const { description } = await render(
      listItem(
        fleetIssue({
          status: status('In progress'),
          priority: 'high',
          size: 'M',
          assignee: PIOTR,
        }),
      ),
    );
    expect(description()).toEqual(['In progress', 'High priority', 'Size M', 'Assigned to Piotr']);
  });

  it('draws the empty face for no assignee and nothing for no size', async () => {
    const { el, description } = await render(listItem(fleetIssue({ priority: 'lowest' })));
    expect(description()).toEqual(['To do', 'Lowest priority', 'Unassigned']);
    expect([el.querySelector('app-size-chip'), el.querySelector('svg.empty') !== null]).toEqual([
      null,
      true,
    ]);
  });

  it('keeps a 160-character title whole in the name and in sight, wrapping in whole words', async () => {
    const title = `${'Stocktake of the northern warehouse before the quarter ends, '.repeat(3)}`
      .slice(0, 160)
      .trim();
    const { el, link } = await render(listItem(fleetIssue({ key: 'LOGISTICS1-1234', title })));
    expect(title.length).toBeGreaterThan(150);
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe(`LOGISTICS1-1234 ${title}`);
    const cell = el.querySelector('.title') as Element;
    expect([
      declared(cell, 'text-overflow'),
      declared(cell, 'white-space'),
      declared(cell, 'overflow-wrap'),
    ]).toEqual(['', '', 'break-word']);
    // Under 640 too: the title's own line holds it whole, no clamp at two lines.
    expect([
      declared(cell, '-webkit-line-clamp', 'width < 640px'),
      declared(cell, 'overflow-wrap', 'width < 640px'),
    ]).toEqual(['', 'anywhere']);
  });

  // The owner chose whole words over rows that keep their height (2026-12-01 beside a pane, 2026-12-05 everywhere, the Sprints pane's rows the case in point): the title wraps in every list, its cell 10 px over and under it so a one-line row stays 44 px; a row with a foot line keeps its own 10 px over its first line, so the cell takes none (night CI 2026-12-04, foot-line flow).
  it('gives the title’s cell 10 px over and under it, but not on a row with a foot line, which keeps its own insets', async () => {
    const { el } = await render(listItem(fleetIssue()));
    const cell = el.querySelector('.title-cell') as Element;
    expect([
      declared(cell, 'padding-block'),
      declared(cell, 'padding-block', 'width < 640px'),
    ]).toEqual(['var(--space-10)', '0px']);
    el.querySelector('app-issue-row')!.classList.add('footed');
    expect(declared(cell, 'padding-block')).toBe('');
  });

  // 2026-12-05, a long title beside three labels and an epic wrapped to six lines: the title asks for its measure (or its own width), and the meta wraps under it, on its start, where the cell has less.
  it('keeps the title its measure and wraps the meta under it, never the other way round', async () => {
    const { el } = await render(listItem(fleetIssue()));
    const [cell, title] = ['.title-cell', '.title'].map((s) => el.querySelector(s) as Element);
    expect([
      declared(cell!, 'flex-wrap'),
      declared(title!, 'flex'),
      declared(title!, 'max-inline-size'),
      declared(title!, 'margin-inline-end'),
    ]).toEqual(['wrap', '1 1 min(var(--row-measure), 100%)', 'max-content', 'auto']);
  });

  it('sizes the key column for the project key and four digits, so FLT-99 to FLT-100 moves no title', async () => {
    const { el } = await render(listItem(fleetIssue({ key: 'FLT-7' })));
    const sizer = el.querySelector('.key-sizer') as Element;
    // An invisible key in the key column: the column is at least as wide as FLT-0000, in the key's own type.
    expect([
      sizer.getAttribute('aria-hidden'),
      sizer.textContent?.replace(/\s+/g, ''),
      sizer.closest('a'),
      declared(sizer, 'grid-column'),
      declared(sizer, 'visibility'),
    ]).toEqual(['true', 'FLT-0000', null, 'key', 'hidden']);
  });

  it('sets the status in the small type role, size and line together', async () => {
    const { el } = await render(listItem(fleetIssue()));
    const cell = el.querySelector('.status') as Element;
    expect([declared(cell, 'font-size'), declared(cell, 'line-height')]).toEqual([
      'var(--fs-small)',
      'var(--lh-small)',
    ]);
  });

  it('leaves the status out of the row and its description when showStatus is false (the backlog, plan decision 28)', async () => {
    @Component({
      imports: [IssueRow],
      template: `<ul>
        <li><app-issue-row [item]="item" [showStatus]="false" /></li>
      </ul>`,
    })
    class Plain {
      readonly item = listItem(fleetIssue({ status: status('In progress'), size: 'S' }));
    }
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Plain);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const link = el.querySelector('a') as HTMLAnchorElement;
    expect(el.querySelector('.status')).toBeNull();
    expect(el.textContent).not.toContain('In progress');
    const ids = (link.getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids).toHaveLength(3);
    expect(ids.every((id) => document.getElementById(id) !== null)).toBe(true);
  });

  it("marks a done row of the backlog's compact lists, which have no lead column, by a quiet title and its status said, its type glyph in its place (backlog-c frame 01, C2)", async () => {
    @Component({
      imports: [IssueRow],
      template: `<ul>
        @for (item of items; track item.id) {
          <li><app-issue-row [item]="item" [showStatus]="false" compact /></li>
        }
      </ul>`,
    })
    class Compact {
      readonly items = [
        listItem(fleetIssue({ status: status('Done') })),
        listItem(fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000450', key: 'FLT-450' })),
      ];
    }
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Compact);
    await fixture.whenStable();
    const [done, open] = [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')];
    const said = done?.querySelector('.tw\\:sr-only[id]');
    expect([
      done?.querySelector('app-type-icon.type svg')?.getAttribute('data-icon'),
      done?.querySelector('app-status-glyph'),
      done?.querySelector('.lead'),
      said?.textContent?.trim(),
    ]).toEqual(['bug', null, null, 'Done']);
    const ids = done?.querySelector('a')?.getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(ids).toContain(said?.id);
    expect(declared(done?.querySelector('.title') as Element, 'color')).toBe('var(--text3)');
    // An open row has no lead cell either, and its title in --text.
    expect(open?.querySelector('.lead')).toBeNull();
    expect(declared(open?.querySelector('.title') as Element, 'color')).toBe('');
  });

  it('projects a lead cell after its link when one is given, and keeps the lead area empty otherwise (plan decision 28)', async () => {
    @Component({
      imports: [IssueRow],
      template: `<ul>
        <li>
          <app-issue-row [item]="item" [showStatus]="false" compact
            ><button issueRowLead type="button" i18n>Move FLT-449</button></app-issue-row
          >
        </li>
        <li><app-issue-row [item]="item" [showStatus]="false" compact /></li>
      </ul>`,
    })
    class Lead {
      readonly item = listItem(fleetIssue());
    }
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Lead);
    await fixture.whenStable();
    const [given, plain] = [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')];
    const handle = given?.querySelector('button');
    expect(handle?.textContent).toBe('Move FLT-449');
    // After the link in the reading and tab order: link, then handle (backlog-c frame 08).
    const link = given?.querySelector('a') as HTMLAnchorElement;
    expect(link.compareDocumentPosition(handle as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(plain?.querySelector('button')).toBeNull();
    expect(plain?.querySelector('.lead')).toBeNull();
  });

  it('tells assistive technology the shortcut of an open row, and of no done row', async () => {
    @Component({
      imports: [IssueRow],
      template: `<ul>
        @for (item of items; track item.id) {
          <li><app-issue-row [item]="item" [showStatus]="false" compact [shortcuts]="keys" /></li>
        }
        <li><app-issue-row [item]="first" [showStatus]="false" compact /></li>
      </ul>`,
    })
    class Shortcuts {
      readonly keys = 'Alt+ArrowUp Alt+ArrowDown';
      readonly first = listItem(fleetIssue());
      readonly items = [
        listItem(fleetIssue()),
        listItem(
          fleetIssue({
            id: '019aa0c0-0000-7000-8000-000000000450',
            key: 'FLT-450',
            status: status('Done'),
          }),
        ),
      ];
    }
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Shortcuts);
    await fixture.whenStable();
    const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('aria-keyshortcuts'))).toEqual([
      'Alt+ArrowUp Alt+ArrowDown',
      null,
      null,
    ]);
  });

  it('takes priority and size out of a narrow card in the compact rows only', async () => {
    const { el } = await render(listItem(fleetIssue({ size: 'M' })));
    const narrow = (selector: string) =>
      declared(el.querySelector(selector) as Element, 'display', 'issue-list (width < 420px)');
    expect([narrow('.priority'), narrow('.size')]).toEqual(['', '']);
    el.querySelector('app-issue-row')?.classList.add('compact');
    expect([narrow('.priority'), narrow('.size')]).toEqual(['none', 'none']);
  });

  // Issue preview plan, task 2a.5: the issue list's card keeping clear of the pane narrows as a sprint pane's does, so its rows give way too; without the pane the list is as it was.
  it('takes priority and size out of the issue list’s narrow card only while it keeps clear of the preview', async () => {
    const { el } = await render(listItem(fleetIssue({ size: 'M' })));
    const at = (selector: string, width: string) =>
      declared(el.querySelector(selector) as Element, 'display', `issue-list (width < ${width})`);
    const shown = () => [at('.priority', '420px'), at('.size', '420px')];
    expect(shown()).toEqual(['', '']);
    el.classList.add('reserve');
    expect(shown()).toEqual(['none', 'none']);
  });

  it('puts its cells on the named lines of the list, also in the two-line rows under 640', async () => {
    const { el } = await render(listItem(fleetIssue({ size: 'M' })));
    const narrow = (selector: string) =>
      declared(el.querySelector(selector) as Element, 'grid-area', '(width < 640px)');
    expect([narrow('.type'), narrow('.key'), narrow('.status'), narrow('.face')]).toEqual([
      '1 / type',
      '1 / key',
      '1 / status',
      '1 / face',
    ]);
    expect(narrow('.title-cell')).toBe('2 / type-start / 3 / face-end');
  });

  it('keeps "+N" on a row with no room for any label, as before the board learned to give way (plan decision 25)', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const w = this.matches('.label') ? 80 : this.matches('.probe') ? 28 : 0;
      return { x: 0, y: 0, top: 0, left: 0, right: w, bottom: 22, width: w, height: 22 } as DOMRect;
    });
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this.matches('app-label-chips') ? 20 : 0;
    });
    try {
      @Component({
        imports: [IssueRow],
        template: `<ul>
          <li><app-issue-row [item]="item" withLabels /></li>
        </ul>`,
      })
      class Labelled {
        readonly item = listItem(
          fleetIssue({ labels: ['proof of delivery', 'offline', 'driver app'] }),
        );
      }
      TestBed.configureTestingModule({ providers: [provideRouter([])] });
      const fixture = TestBed.createComponent(Labelled);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const more = el.querySelector('app-label-chips .more:not(.probe)');
      expect([
        el.querySelectorAll('app-label-chips > .label:not([hidden])').length,
        more?.hasAttribute('hidden'),
        more?.textContent?.trim(),
      ]).toEqual([0, false, '+3']);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('rowSeed (issue preview plan, task 2b.1)', () => {
  it('hands the preview what the row knows, with the view’s project; none for an epic, whose share bar the row cannot draw', () => {
    const issue = fleetIssue({ assignee: PIOTR });
    const { key, title, status: shown, type, assignee, parent, epicColor } = issue;
    expect(rowSeed(listItem(issue), FLEET)).toEqual({
      key,
      title,
      status: shown,
      type,
      assignee,
      parent,
      epicColor,
      project: FLEET,
    });
    const epic = listItem(fleetIssue({ type: { ...issue.type, level: 'epic' } }));
    expect(rowSeed(epic, FLEET)).toBeNull();
  });
});

describe('IssueRow: a request (Customer Service plan, Task 8)', () => {
  const request = (clock: RequestClock | null) =>
    ({
      ...listItem(fleetIssue({ labels: ['fuel cards', 'reports'] })),
      customer: { company: 'Northwind', state: 'team_replied', clock },
    }) as IssueListItem;

  it('leads the meta with the mark and the time; the link says them first', async () => {
    const { el, description } = await render(
      request({ kind: 'waiting', since: '2026-11-29T08:40:00.000Z' }),
    );
    const meta = el.querySelector('.meta')!;
    expect([...meta.children].map((child) => child.className.split(' ')[0])).toEqual(['request']);
    expect(meta.querySelector('app-request-time .full')?.textContent?.trim()).toMatch(
      /^Waiting \d+ h$/,
    );
    expect(description()[0]).toMatch(/^Request of Northwind\. Waiting \d+ h\.$/);
  });

  it('says the state of a request with no time on the issue list', async () => {
    const { el, description } = await render(request(null));
    expect(el.querySelector('.meta .request-state')?.textContent?.trim()).toBe('Team replied');
    expect(description()[0]).toBe('Request of Northwind. Team replied.');
  });
});
