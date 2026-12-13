import { TestBed } from '@angular/core/testing';
import { declared } from '../ui/atoms/testing';
import type { IdeaRow } from '@wilco/contracts';
import { ideaShapeOf, type IdeaShape } from './idea-skeleton-head';
import { IssueSkeleton } from './issue-skeleton';

const FULL: IdeaShape = { share: 'line', update: true };

async function render(part: 'all' | 'body' = 'all', framed = false, idea: IdeaShape | null = null) {
  const fixture = TestBed.createComponent(IssueSkeleton);
  fixture.componentRef.setInput('part', part);
  fixture.componentRef.setInput('framed', framed);
  fixture.componentRef.setInput('idea', idea);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('IssueSkeleton', () => {
  it('draws only what stands under the header with part body, its cards waiting out the busy delay themselves (issue preview plan, task 2b.1)', async () => {
    const el = await render('body');
    expect([
      [...el.children].map((part) => part.classList[0]),
      el.classList.contains('body-only'),
    ]).toEqual([['rail', 'body'], true]);
  });
  it('draws the header, the eight rail rows, the description and two activity rows on the page’s areas, with no text', async () => {
    const el = await render();
    expect([
      [...el.children].map((part) => part.classList[0]),
      el.querySelectorAll('.rail .row:not(.two-only)').length,
      el.querySelectorAll('.description .line').length,
      el.querySelectorAll('.entry').length,
      el.textContent?.trim(),
    ]).toEqual([['head', 'rail', 'body'], 8, 3, 2, '']);
  });
  it('draws the rail as tall as the drawn one on a sheet 640 to 960 wide: three rows more, two groups of three on the left and the plan from Sprint on the right', async () => {
    const el = await render();
    const rows = [...el.querySelectorAll('.rail .rows > .row')];
    const marked = (name: string) =>
      rows.flatMap((row, at) => (row.classList.contains(name) ? [at] : []));
    expect([rows.length, marked('two-only'), marked('group'), marked('column-start')]).toEqual([
      11,
      [8, 9, 10],
      [3, 10],
      [6],
    ]);
  });
  it('draws a header as tall as the page’s: the crumbs, the key line, a title of two lines, the status row with Send to, the two copies and Assigned to, and the follow line; in a frame no crumbs and no help’s room', async () => {
    const parts = (el: HTMLElement) =>
      [...el.querySelector('.head')!.children].map((part) => part.classList[0]);
    const page = await render();
    const frame = await render('all', true);
    expect([
      parts(page),
      page.querySelectorAll('.title > .wl-skeleton').length,
      [...page.querySelector('.status')!.children].map((part) => part.classList[0]),
      page.querySelectorAll('.copies .copy > .wl-skeleton').length,
      declared(page.querySelector('.head')!, 'padding-inline-end'),
      parts(frame),
      frame.querySelector('.head')!.classList.contains('framed'),
    ]).toEqual([
      ['crumbs', 'key', 'title', 'status', 'wl-skeleton'],
      2,
      ['wl-skeleton', 'wl-skeleton', 'copies', 'wl-skeleton'],
      2,
      'var(--issue-skeleton-help)',
      ['key', 'title', 'status', 'wl-skeleton'],
      true,
    ]);
  });
  it('draws an idea’s header for a key known to be an idea’s: the crumbs, then the stage’s key line, a display title of two lines, the follow line, the pitch of two lines, Raised by, the share with its line, and the latest update with its sentence, no status row; under 640 a line more for the title and the pitch (not in a frame) and a second for the sentence; in a frame no crumbs', async () => {
    const page = await render('all', false, FULL);
    const frame = await render('all', true, FULL);
    const head = (el: HTMLElement) =>
      [...el.querySelector('.head')!.children].map((part) =>
        part.localName.startsWith('app-') ? part.localName : part.classList[0],
      );
    const idea = page.querySelector('app-idea-skeleton-head')!;
    expect([
      head(page),
      [...idea.children].map((part) => part.className),
      idea.querySelectorAll('.title > .wl-skeleton:not(.small)').length,
      idea.querySelectorAll('.pitch > .line:not(.small)').length,
      [
        idea.querySelector('.title > .small')!,
        idea.querySelector('.pitch > .small')!,
        idea.querySelector('.say > .narrow')!,
      ].map((line) => [declared(line, 'display'), declared(line, 'display', 'width < 640px')]),
      page.querySelector('.status'),
      head(frame),
      [idea, frame.querySelector('app-idea-skeleton-head')!].map((part) =>
        part.classList.contains('framed'),
      ),
      page.textContent?.trim(),
    ]).toEqual([
      ['crumbs', 'app-idea-skeleton-head'],
      ['key', 'title', 'line follow', 'pitch', 'line raised', 'share', 'line now', 'say'],
      2,
      2,
      [
        ['block | none', 'flex | flex'],
        ['flex | none', 'flex | flex'],
        ['flex | none', 'flex | flex'],
      ],
      null,
      ['app-idea-skeleton-head'],
      [false, true],
      '',
    ]);
  });
  it('draws the share alone, or "Not in delivery yet", and "No update yet" on one line, as the Ideas list’s row says the idea holds', async () => {
    const parts = async (shape: IdeaShape) =>
      [...(await render('all', false, shape)).querySelector('app-idea-skeleton-head')!.children]
        .slice(5)
        .map((part) => `${part.className}${part.querySelector('.share-line') ? '+line' : ''}`);
    expect([
      await parts(FULL),
      await parts({ share: 'bar', update: true }),
      await parts({ share: 'none', update: false }),
    ]).toEqual([
      ['share+line', 'line now', 'say'],
      ['share', 'line now', 'say'],
      ['not-yet', 'line now alone'],
    ]);
  });
  it('reads an idea’s shape from its row: the share when work is attached, its line when some is moving or it grew in a week, the sentence under any update, a health-only one too ("Set to At risk"); with no row, the whole header', () => {
    const row = (delivery: Partial<IdeaRow['delivery']>, body: string | null) =>
      ({
        delivery: {
          attached: true,
          empty: false,
          done: 20,
          inProgress: 0,
          doneWeekAgo: 20,
          ...delivery,
        },
        latestUpdate: body === null ? null : { body },
      }) as IdeaRow;
    expect([
      ideaShapeOf(undefined),
      ideaShapeOf(row({ inProgress: 10 }, 'Tunnel test passed.')),
      ideaShapeOf(row({ doneWeekAgo: 10 }, '')),
      ideaShapeOf(row({ done: 100, inProgress: 10, doneWeekAgo: 100 }, 'Shipped.')),
      ideaShapeOf(row({ attached: false, done: 0, doneWeekAgo: 0 }, null)),
    ]).toEqual([
      { share: 'line', update: true },
      { share: 'line', update: true },
      { share: 'line', update: true },
      { share: 'bar', update: true },
      { share: 'none', update: false },
    ]);
  });
  it('keeps Details open in a frame, as the frame draws it at every width: all eleven rows of a plain issue with the rail’s group gap, never the page’s closed Details under 640', async () => {
    const page = await render('body');
    const frame = await render('body', true);
    const narrow = 'width < 640px';
    expect([
      frame.classList.contains('framed'),
      declared(frame.querySelector('.two-only')!, 'display'),
      declared(frame.querySelector('.row.group')!, 'margin-block-start'),
      declared(frame.querySelector('.rows')!, 'display', narrow),
      declared(frame.querySelector('.summary')!, 'display', narrow),
      declared(frame.querySelector('.row')!, 'min-block-size', narrow),
      declared(page.querySelector('.rows')!, 'display', narrow),
      declared(page.querySelector('.summary')!, 'display', narrow),
    ]).toEqual([
      true,
      'flex | none | flex',
      'var(--space-2) | var(--issue-skeleton-group)',
      '',
      '',
      'var(--control-lg) | var(--control-lg)',
      'none | none',
      'flex | flex',
    ]);
  });
  it('draws what the page shows under 640 too: the closed Details with its two summary lines, and each entry’s time with its sentence', async () => {
    const el = await render();
    expect([
      el.querySelectorAll('.rail .summary .wl-skeleton').length,
      [...el.querySelectorAll('.entry')].map((entry) =>
        [...(entry.querySelector('.text')?.children ?? [])].map((part) => part.classList[1]),
      ),
    ]).toEqual([
      2,
      [
        ['sentence', 'time'],
        ['sentence', 'time'],
      ],
    ]);
  });
  it('starts the rail’s values where the rail’s own values start, and draws the time as wide as frame 01', async () => {
    const el = await render();
    expect([
      declared(el.querySelector('.rail .row')!, 'gap'),
      declared(el.querySelector('.time')!, 'inline-size'),
    ]).toEqual(['var(--space-32)', 'var(--issue-skeleton-time)']);
  });
});
