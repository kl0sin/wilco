import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Issue, Status } from '@wilco/contracts';
import { IssueHeader } from './issue-header';
import { FLEET, fleetIssue, status } from './testing';

const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };

const LINE = 'Start FLT-449 in wilco: call start_issue with key FLT-449, then work from its brief.';

async function render(
  issue: Issue,
  { canCopy = false, copies = true, next = null as Status | null } = {},
) {
  const copy = vi.fn<(text: string) => boolean>(() => copies);
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: Clipboard, useValue: { copy } }],
  });
  const fixture = TestBed.createComponent(IssueHeader);
  fixture.componentRef.setInput('canCopy', canCopy);
  fixture.componentRef.setInput('issue', issue);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  fixture.componentRef.setInput('canUpdate', true);
  fixture.componentRef.setInput('canMove', true);
  fixture.componentRef.setInput('next', next);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  return { el, text, fixture, copy };
}

describe('IssueHeader', () => {
  it('shows the type icon, the key at sm with its quiet prefix, the title, the status and who it is assigned to', async () => {
    const { el, text } = await render(fleetIssue({ assignee: PIOTR }));
    const key = el.querySelector('app-issue-key');
    expect([
      el.querySelector('app-type-icon') !== null,
      key?.getAttribute('data-size'),
      text(key?.querySelector('.prefix')),
      text(el.querySelector('h1')),
      text(el.querySelector('#status-button')),
      text(el.querySelector('.assigned')),
      el.querySelector('.assigned app-person-label app-face') !== null,
    ]).toEqual([
      true,
      'sm',
      'FLT-',
      'Sign-in loop with single sign-on',
      'To do',
      'Assigned to Piotr',
      true,
    ]);
  });

  it('says Assigned to Unassigned with the empty face', async () => {
    const { el, text } = await render(fleetIssue());
    expect([
      text(el.querySelector('.assigned')),
      el.querySelector('.assigned app-person-label svg.empty') !== null,
    ]).toEqual(['Assigned to Unassigned', true]);
  });

  it('offers a quiet Copy line for assistant that changes nothing', async () => {
    const { el, fixture, copy } = await render(fleetIssue(), { canCopy: true });
    const button = el.querySelector<HTMLButtonElement>('app-copy-button button');
    expect([
      button?.textContent?.trim(),
      button?.classList.contains('wl-btn--accent'),
      button?.classList.contains('wl-btn--ghost'),
    ]).toEqual(['Copy line for assistant', false, true]);
    // Between the status and who it is assigned to (board-c-moves frame 24).
    expect(
      el.querySelector('.row app-status-control + app-copy-button + .assigned'),
    ).not.toBeNull();
    button?.click();
    await fixture.whenStable();
    expect(copy.mock.calls).toEqual([[LINE]]);
    expect(el.querySelector('app-copy-button .copied')?.textContent?.trim()).toBe('Copied');
    expect(el.textContent).not.toMatch(/\bStart\b/);
  });

  it('offers Send to the next status beside the pill, quiet, and emits it on a press', async () => {
    const review = status('Code review');
    const { el, fixture, text } = await render(fleetIssue(), { canCopy: true, next: review });
    const send = el.querySelector<HTMLButtonElement>('button.send');
    const sent: Status[] = [];
    fixture.componentInstance.send.subscribe((target) => sent.push(target));
    expect([
      text(send),
      send?.classList.contains('wl-btn--line'),
      send?.querySelector('app-status-glyph') !== null,
      send?.querySelector('app-key-cap'),
    ]).toEqual(['Send to Code review', true, true, null]);
    // After the pill, before Copy line for assistant (d-beacon-signal issue.html draws it beside the pill).
    expect(
      el.querySelector('.row app-status-control + button.send + app-copy-button + .assigned'),
    ).not.toBeNull();
    send?.click();
    expect(sent).toEqual([review]);
  });

  it('offers no Send to without a next status', async () => {
    const { el } = await render(fleetIssue(), { canCopy: true });
    expect(el.querySelector('button.send')).toBeNull();
  });

  it('offers no copy line on a done issue or to a person who may not work', async () => {
    const done = await render(fleetIssue({ status: status('Done') }), { canCopy: true });
    expect(done.el.querySelector('app-copy-button')).toBeNull();
    TestBed.resetTestingModule();
    const viewer = await render(fleetIssue());
    expect(viewer.el.querySelector('app-copy-button')).toBeNull();
  });

  it('shows the line to copy by hand when the copy fails', async () => {
    const { el, fixture } = await render(fleetIssue(), { canCopy: true, copies: false });
    el.querySelector<HTMLButtonElement>('app-copy-button button')?.click();
    await fixture.whenStable();
    const block = el.querySelector('app-code-block');
    expect(block?.querySelector('pre')?.textContent).toContain(LINE);
    expect(document.getSelection()?.toString()).toBe(LINE);
    expect(block?.textContent).toContain('Copy did not work. The text is selected');
    // One control per name: the block's own Copy is not a second "Copy line for assistant".
    const names = [...el.querySelectorAll('button')].map(
      (b) => b.getAttribute('aria-label') ?? b.textContent?.trim(),
    );
    expect(names.filter((name) => name === 'Copy line for assistant')).toHaveLength(1);
    expect(names).toContain('Copy again');
    // A second failure selects the line again, as the sentence says.
    document.getSelection()?.removeAllRanges();
    el.querySelector<HTMLButtonElement>('app-copy-button button')?.click();
    await fixture.whenStable();
    expect(document.getSelection()?.toString()).toBe(LINE);
    // Another issue starts without it.
    fixture.componentRef.setInput('issue', fleetIssue({ key: 'FLT-450' }));
    await fixture.whenStable();
    expect(el.querySelector('app-code-block')).toBeNull();
  });

  // Epics plan task 2.6: "· in" and the epic's tag on the key line after the key, the tag a link to the epic's page; no type words.
  it('names the issue’s epic on the key line after the key, as a link to the epic’s page', async () => {
    const driver = {
      key: 'FLT-180',
      title: 'Driver app works offline in tunnels and car parks',
      color: 'violet',
    } as const;
    const { el, text } = await render(fleetIssue({ parent: driver }));
    const line = el.querySelector('.keyline');
    const link = line?.querySelector('a');
    expect([
      [...(line?.children ?? [])].map((child) => child.tagName.toLowerCase()),
      text(line?.querySelector('.in')),
      line?.querySelector('.dot')?.getAttribute('aria-hidden'),
      link?.getAttribute('href'),
      link?.getAttribute('aria-label'),
      link?.querySelector('app-epic-tag')?.getAttribute('data-name'),
      link?.querySelector('app-epic-tag')?.getAttribute('title'),
    ]).toEqual([
      ['app-type-icon', 'app-issue-key', 'span', 'span', 'a'],
      'in',
      'true',
      '/issues/FLT-180',
      `Epic: ${driver.title}`,
      'shown',
      driver.title,
    ]);
    expect(text(line)).not.toContain('Bug');
  });

  it('keeps the key line the type glyph and the key for an issue without an epic', async () => {
    const { el } = await render(fleetIssue());
    expect(el.querySelector('.keyline')?.children.length).toBe(2);
  });

  // Epics plan task 4.1: an epic's share after the status pill, as a bar and words, never a count.
  it('draws an epic’s share after its status: a bar, "40% done", and both shares in words for a screen reader', async () => {
    const epic = fleetIssue({
      type: FLEET.types[2]!,
      epicColor: 'violet',
      children: { todo: 4, inProgress: 2, done: 4 },
    });
    const { el, text } = await render(epic);
    const share = el.querySelector('.row .share')!;
    expect(share.previousElementSibling?.tagName).toBe('APP-STATUS-CONTROL');
    expect([
      share.getAttribute('role'),
      share.getAttribute('aria-label'),
      text(share.querySelector('.percent')),
      share.querySelector('app-share-bar, .bar')?.getAttribute('aria-hidden'),
    ]).toEqual(['img', '40% done, 20% in progress', '40% done', 'true']);
  });

  it('says "No issues yet" for an epic with none, and draws no share for a standard issue', async () => {
    const empty = fleetIssue({
      type: FLEET.types[2]!,
      children: { todo: 0, inProgress: 0, done: 0 },
    });
    const { el, text } = await render(empty);
    expect([text(el.querySelector('.row .share')), el.querySelector('.row .share .bar')]).toEqual([
      'No issues yet',
      null,
    ]);
    TestBed.resetTestingModule();
    const { el: standard } = await render(fleetIssue());
    expect(standard.querySelector('.share')).toBeNull();
  });
});
