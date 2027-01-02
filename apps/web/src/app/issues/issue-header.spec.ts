import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Issue, Status } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { ToastService } from '../toasts/toast.service';
import { IssueHeader } from './issue-header';
import { FLEET, fleetIssue, status } from './testing';

const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };

const LINE = 'Start FLT-449 in wilco: call start_issue with key FLT-449, then work from its brief.';

async function render(
  issue: Issue,
  {
    canCopy = false,
    copies = true,
    next = null as Status | null,
    canDelete = false,
    held = false,
    branchName = null as string | null,
  } = {},
) {
  const copy = vi.fn<(text: string) => boolean>(() => copies);
  const show = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: Clipboard, useValue: { copy } },
      { provide: ToastService, useValue: { show } },
    ],
  });
  const fixture = TestBed.createComponent(IssueHeader);
  fixture.componentRef.setInput('canCopy', canCopy);
  fixture.componentRef.setInput('issue', issue);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  fixture.componentRef.setInput('canUpdate', true);
  fixture.componentRef.setInput('canMove', true);
  fixture.componentRef.setInput('next', next);
  fixture.componentRef.setInput('canDelete', canDelete);
  fixture.componentRef.setInput('held', held);
  fixture.componentRef.setInput('branchName', branchName);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  return { el, text, fixture, copy, show };
}

describe('IssueHeader', () => {
  describe('who else is looking (live updates design, "Presence"; review 2026-12-12)', () => {
    const MAJA = { id: '019aa0c0-0000-7000-8000-000000000005', name: 'Maja W.', image: null };
    async function looking() {
      const shown = await render(fleetIssue());
      document.body.append(shown.el);
      shown.fixture.componentRef.setInput('here', [MAJA]);
      await shown.fixture.whenStable();
      const faces = shown.el.querySelector<HTMLButtonElement>('app-presence-line button.faces');
      const title = shown.el.querySelector<HTMLElement>('app-issue-title h1');
      const focus = vi.spyOn(title as HTMLElement, 'focus');
      const leave = async () => {
        shown.fixture.componentRef.setInput('here', []);
        await shown.fixture.whenStable();
      };
      return { ...shown, faces, title, focus, leave };
    }
    afterEach(() => document.querySelectorAll('app-issue-header').forEach((el) => el.remove()));

    it('moves focus to the title, without scrolling, when the last person leaves while their faces hold it', async () => {
      const { el, faces, title, focus, leave } = await looking();
      faces?.focus();
      await leave();
      expect(el.querySelector('app-presence-line button')).toBeNull();
      expect(document.activeElement).toBe(title);
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    });

    it('stands at the key line’s end, before More: the line’s height never changes (presence-steady B, 2026-12-12)', async () => {
      const { el } = await looking();
      const line = el.querySelector('.keyline');
      expect(line?.querySelector('app-presence-line')).not.toBeNull();
      expect(el.querySelector(':scope app-issue-title ~ app-presence-line')).toBeNull();
    });

    it('says idea on an idea’s header', async () => {
      const { el, fixture } = await looking();
      fixture.componentRef.setInput('idea', true);
      await fixture.whenStable();
      expect(
        el.querySelector('.keyline app-presence-line .faces')?.getAttribute('aria-label'),
      ).toBe('Looking at this idea: Maja W.');
    });

    it('leaves focus where it is when it was not on the faces: on the body, the page does not jump to the title', async () => {
      const { focus, leave } = await looking();
      (document.activeElement as HTMLElement | null)?.blur();
      expect(document.activeElement).toBe(document.body);
      await leave();
      expect(document.activeElement).toBe(document.body);
      expect(focus).not.toHaveBeenCalled();
    });
  });

  it('held (issue preview plan, task 2b.1): every control in its live box, unavailable, and nothing sent', async () => {
    const issue = fleetIssue();
    const next = FLEET.statuses[1]!;
    const live = await render(issue, { next, canDelete: true, canCopy: true });
    const shape = (el: HTMLElement) =>
      [...el.querySelectorAll('button')].map((button) => button.className.split(' ')[0]);
    const liveShape = shape(live.el);
    TestBed.resetTestingModule();
    const { el, fixture } = await render(issue, {
      next,
      canDelete: true,
      canCopy: true,
      held: true,
    });
    const sent: string[] = [];
    fixture.componentInstance.editTitle.subscribe(() => sent.push('edit'));
    fixture.componentInstance.send.subscribe(() => sent.push('send'));
    fixture.componentInstance.startMove.subscribe(() => sent.push('move'));
    const pill = el.querySelector<HTMLButtonElement>('#status-button')!;
    const send = el.querySelector<HTMLButtonElement>('.send')!;
    el.querySelector<HTMLButtonElement>('.title-button')!.click();
    send.click();
    pill.click();
    el.querySelector<HTMLButtonElement>('.more')!.click();
    await fixture.whenStable();
    expect([
      shape(el),
      pill.getAttribute('aria-disabled'),
      send.getAttribute('aria-disabled'),
      el.querySelector('.more')?.getAttribute('aria-disabled'),
      el.querySelector('.copies button')?.getAttribute('aria-disabled'),
      pill.getAttribute('aria-expanded'),
      document.querySelector('.cdk-overlay-container [role="menu"]'),
      sent,
    ]).toEqual([liveShape, 'true', 'true', 'true', 'true', 'false', null, []]);
  });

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

  it('offers a quiet Copy line for assistant that changes nothing and says it by toast', async () => {
    const { el, fixture, copy, show } = await render(fleetIssue(), { canCopy: true });
    const button = el.querySelector<HTMLButtonElement>('.copies button');
    expect([
      button?.textContent?.trim(),
      button?.classList.contains('wl-btn--accent'),
      button?.classList.contains('wl-btn--ghost'),
    ]).toEqual(['Copy line for assistant', false, true]);
    // Between the status and who it is assigned to (board-c-moves frame 24).
    expect(el.querySelector('.row .status-line + .copies + .assigned')).not.toBeNull();
    button?.click();
    await fixture.whenStable();
    expect(copy.mock.calls).toEqual([[LINE]]);
    // By toast, so nothing in the row moves (code-and-releases design, "Header").
    expect(show.mock.calls).toEqual([['Copied the line for your assistant', 'done']]);
    expect(el.querySelector('.copied')).toBeNull();
    expect(el.textContent).not.toMatch(/\bStart\b/);
  });

  it('offers Copy branch name beside it, on a done issue too, written in the click and said by toast with the name', async () => {
    const name = 'feature/flt-449-token-expiry';
    const { el, fixture, copy, show, text } = await render(fleetIssue({ status: status('Done') }), {
      canCopy: true,
      branchName: name,
    });
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.copies button')];
    expect(buttons.map((b) => text(b))).toEqual(['Copy branch name']);
    expect(buttons[0]?.classList.contains('wl-btn--ghost')).toBe(true);
    buttons[0]?.click();
    await fixture.whenStable();
    expect(copy.mock.calls).toEqual([[name]]);
    expect(show.mock.calls).toEqual([
      ['Copied the branch name', 'done', undefined, undefined, name],
    ]);
    TestBed.resetTestingModule();
    const open = await render(fleetIssue(), { canCopy: true, branchName: name });
    expect([...open.el.querySelectorAll('.copies button')].map((b) => open.text(b))).toEqual([
      'Copy line for assistant',
      'Copy branch name',
    ]);
  });

  it('holds Copy branch name while a seed stands for the issue', async () => {
    const { el, fixture, copy } = await render(fleetIssue(), {
      held: true,
      branchName: 'feature/flt-449',
    });
    const button = el.querySelector<HTMLButtonElement>('.copies button');
    expect(button?.getAttribute('aria-disabled')).toBe('true');
    button?.click();
    await fixture.whenStable();
    expect(copy).not.toHaveBeenCalled();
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
      el.querySelector('.row .status-line + button.send + .copies + .assigned'),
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
    expect(done.el.querySelector('.copies')).toBeNull();
    TestBed.resetTestingModule();
    const viewer = await render(fleetIssue());
    expect(viewer.el.querySelector('.copies')).toBeNull();
  });

  it('shows the line to copy by hand when the copy fails', async () => {
    const { el, fixture } = await render(fleetIssue(), { canCopy: true, copies: false });
    el.querySelector<HTMLButtonElement>('.copies button')?.click();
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
    el.querySelector<HTMLButtonElement>('.copies button')?.click();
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
      ['app-type-icon', 'app-issue-key', 'span', 'span', 'a', 'span'],
      'in',
      'true',
      '/issues/FLT-180',
      `Epic: ${driver.title}`,
      'shown',
      driver.title,
    ]);
    expect(text(line)).not.toContain('Bug');
  });

  it('keeps the faces’ room on a key line that names an epic while nobody is there, so the name does not wrap anew when someone comes (round 7)', async () => {
    const parent = { key: 'DSP-180', title: 'Billing export', color: 'plum' as const };
    const { el, fixture } = await render(fleetIssue({ parent }));
    const room = () =>
      ['.presence-room', 'app-presence-line'].map((each) => !!el.querySelector(`.keyline ${each}`));
    const empty = room();
    fixture.componentRef.setInput('here', [{ id: 'maja', name: 'Maja W.', image: null }]);
    await fixture.whenStable();
    expect([empty, room()]).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('keeps the key line the type glyph and the key for an issue without an epic', async () => {
    const { el } = await render(fleetIssue());
    expect(el.querySelector('.keyline')?.children.length).toBe(2);
  });

  it('draws an epic’s glyph on its key line in the epic’s own colour, as its rows do', async () => {
    const epic = fleetIssue({ type: FLEET.types[2]!, epicColor: 'violet' });
    const { el } = await render(epic);
    expect(
      el
        .querySelector<SVGElement>('.keyline app-type-icon svg')
        ?.style.getPropertyValue('--type-icon-tone'),
    ).toBe('var(--epic-violet-ink)');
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
    expect(share.closest('app-share-bar')?.previousElementSibling?.matches('.status-line')).toBe(
      true,
    );
    expect([
      share.getAttribute('role'),
      share.getAttribute('aria-label'),
      text(share.querySelector('.percent')),
      share.querySelector('.bar')?.getAttribute('aria-hidden'),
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

  // Deleted issues plan task 3.1: "More for FLT-449" at the key line's end, the comment's "⋯", holding Delete issue… alone.
  describe('More for the issue', () => {
    afterEach(() =>
      document.querySelectorAll('.cdk-overlay-container').forEach((each) => each.remove()),
    );
    const item = () => document.querySelector<HTMLButtonElement>('[role="menuitem"]');

    it('is the comment’s ghost "⋯" at the key line’s end, after the epic’s link and before the title', async () => {
      const driver = {
        key: 'FLT-180',
        title: 'Driver app works offline',
        color: 'violet',
      } as const;
      const { el } = await render(fleetIssue({ parent: driver }), { canDelete: true });
      const line = el.querySelector('.keyline')!;
      const more = line.querySelector<HTMLButtonElement>('button.more');
      expect([
        line.lastElementChild === more,
        more?.getAttribute('aria-label'),
        more?.classList.contains('wl-btn--ghost'),
        more?.classList.contains('wl-btn--sm'),
        more?.querySelectorAll('app-icon').length,
      ]).toEqual([true, 'More for FLT-449', true, true, 1]);
      // Tab order: the epic's link, the "⋯", then the title.
      const order = [...el.querySelectorAll<HTMLElement>('a, button')].map(
        (each) => each.getAttribute('aria-label') ?? each.textContent?.trim(),
      );
      const epic = order.indexOf('Epic: Driver app works offline');
      expect(order.indexOf('More for FLT-449')).toBe(epic + 1);
    });

    it('is not drawn when the page does not offer it', async () => {
      const { el } = await render(fleetIssue());
      expect(el.querySelector('.keyline button')).toBeNull();
      expect(el.querySelector('.keyline')?.children.length).toBe(2);
    });

    it('opens the app’s menu with Delete issue… alone, text only in the danger ink, and emits it', async () => {
      const { el, fixture } = await render(fleetIssue(), { canDelete: true });
      const removed: unknown[] = [];
      fixture.componentInstance.remove.subscribe(() => removed.push(true));
      el.querySelector<HTMLButtonElement>('button.more')!.click();
      await fixture.whenStable();
      const items = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')];
      expect([
        items.map((each) => each.textContent?.trim()),
        items[0]?.classList.contains('wl-menu-item--danger'),
        items[0]?.querySelector('app-icon, svg'),
        document.querySelector('[role="menu"]')?.classList.contains('wl-menu-panel'),
      ]).toEqual([['Delete issue…'], true, null, true]);
      item()!.click();
      await fixture.whenStable();
      expect(removed).toEqual([true]);
      expect(document.querySelector('[role="menu"]')).toBeNull();
    });

    it('opens on Enter with its item focused, and Escape puts focus back on the "⋯"', async () => {
      const { el, fixture } = await render(fleetIssue(), { canDelete: true });
      const more = el.querySelector<HTMLButtonElement>('button.more')!;
      more.focus();
      const press = (target: Element, key: string, keyCode: number) =>
        target.dispatchEvent(
          new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }),
        );
      press(more, 'Enter', 13);
      await fixture.whenStable();
      await vi.waitFor(() => expect(document.activeElement).toBe(item()));
      press(item()!, 'Escape', 27);
      await fixture.whenStable();
      await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
      expect(document.activeElement).toBe(more);
    });

    it('takes focus when the page asks, and says so; with no "⋯" it says it could not', async () => {
      const shown = await render(fleetIssue(), { canDelete: true });
      expect(shown.fixture.componentInstance.focusMore()).toBe(true);
      expect(document.activeElement).toBe(shown.el.querySelector('button.more'));
      TestBed.resetTestingModule();
      const hidden = await render(fleetIssue());
      expect(hidden.fixture.componentInstance.focusMore()).toBe(false);
    });
  });
});

// Ideas plan task 4.1: an idea's header (ideas design, "The issue page's own parts on an idea").
describe('IssueHeader, on an idea', () => {
  async function renderIdea(canDelete = false) {
    const idea = fleetIssue({
      projectKind: 'ideas',
      parent: { key: 'FLT-180', title: 'Offline', color: 'violet' },
    });
    const result = await render(idea, { canCopy: true, next: status('Done'), canDelete });
    result.fixture.componentRef.setInput('idea', true);
    result.fixture.componentRef.setInput('kicker', 'Driver app');
    await result.fixture.whenStable();
    return result;
  }

  it('puts the stage and the kicker on the key line, with no type, key or epic', async () => {
    const { el, text } = await renderIdea();
    const keyline = el.querySelector('.keyline');
    expect([
      keyline?.querySelector('#status-button') !== null,
      text(keyline?.querySelector('.in')),
      keyline?.querySelector('app-type-icon'),
      keyline?.querySelector('app-issue-key'),
      keyline?.querySelector('.epic'),
    ]).toEqual([true, 'Driver app', null, null, null]);
  });

  it('draws no status row: no Send to, no copy line, no Assigned to', async () => {
    const { el } = await renderIdea();
    expect([
      el.querySelector('.row'),
      el.querySelector('.send'),
      el.querySelector('.copies'),
    ]).toEqual([null, null, null]);
  });

  it('keeps the “⋯” at the key line’s end for its Admins', async () => {
    const { el } = await renderIdea(true);
    expect(el.querySelector('.keyline > .more')?.getAttribute('aria-label')).toBe(
      'More for FLT-449',
    );
  });

  it('takes the title’s display size from the idea’s tokens', async () => {
    const { el } = await renderIdea();
    expect(el.querySelector('app-issue-title')?.classList).toContain('idea');
  });
});

// For you plan task 3.2: the follow line, one part in every holder, under the status row (an idea's under its title).
describe('IssueHeader, the follow line', () => {
  const FOLLOWING = { following: true, why: 'reported' as const, hand: null, waiting: null };

  it('draws the line under the status row when the follow was read, and nothing when it was not', async () => {
    const { el, fixture } = await render(fleetIssue());
    expect(el.querySelector('app-follow-line')).toBeNull();
    fixture.componentRef.setInput('follow', FOLLOWING);
    await fixture.whenStable();
    expect([
      el.querySelector('.row + app-follow-line.follow') !== null,
      el.querySelector('app-follow-line .words')?.textContent,
    ]).toEqual([true, 'You follow it: you reported it.']);
  });

  it('keeps the line’s room while a seed stands for the issue, so nothing under it moves', async () => {
    const { el } = await render(fleetIssue(), { held: true });
    expect([
      el.querySelector('.row + .follow.room')?.getAttribute('aria-hidden'),
      el.querySelector('app-follow-line'),
    ]).toEqual(['true', null]);
  });

  it('draws an idea’s line under its title, before the idea’s own part', async () => {
    const { el, fixture } = await render(fleetIssue({ projectKind: 'ideas' }));
    fixture.componentRef.setInput('idea', true);
    fixture.componentRef.setInput('follow', FOLLOWING);
    await fixture.whenStable();
    expect(el.querySelector('app-issue-title + app-follow-line') !== null).toBe(true);
  });

  it('asks the page to turn it, and keeps its look while the page answers', async () => {
    const { el, fixture } = await render(fleetIssue());
    fixture.componentRef.setInput('follow', FOLLOWING);
    await fixture.whenStable();
    let asked = 0;
    fixture.componentInstance.toggleFollow.subscribe(() => asked++);
    const button = el.querySelector<HTMLButtonElement>('app-follow-line button')!;
    button.click();
    await fixture.whenStable();
    expect([asked, button.getAttribute('aria-disabled')]).toEqual([1, null]);
  });
});

// Ideas plan task 4.5: the way back (ideas design, "The web: where Ideas sits", a delivery issue's page).
describe('IssueHeader, on work that delivers an idea', () => {
  const IDEA = { key: 'IDEA-3', title: 'Drivers can work a whole shift without signal' };

  it('draws one line under the title: the idea glyph, "Delivers the idea" and the title as a link to the idea', async () => {
    const { el, text } = await render(fleetIssue({ delivers: IDEA }));
    const line = el.querySelector('app-issue-title + .delivers');
    expect(line).not.toBeNull();
    expect(line?.querySelector('app-icon')?.getAttribute('name')).toBe('idea');
    expect(text(line)).toBe('Delivers the idea Drivers can work a whole shift without signal');
    // The words in --text2, as the prototype's line (ideas review 4).
    expect(declared(line!, 'color')).toBe('var(--text2)');
    const link = line?.querySelector('a');
    expect([link?.getAttribute('href'), link?.getAttribute('title'), text(link)]).toEqual([
      '/issues/IDEA-3',
      IDEA.title,
      IDEA.title,
    ]);
  });

  it('draws nothing for an issue with no counting link of its own (a child of an attached epic), and nothing else changes', async () => {
    // A child of an attached epic: its parent delivers the idea, it does not (ideas review 4).
    const child = await render(
      fleetIssue({
        parent: { key: 'FLT-400', title: 'Some epic', color: 'violet' },
        delivers: null,
      }),
    );
    expect([child.el.querySelector('.epic') !== null, child.el.querySelector('.delivers')]).toEqual(
      [true, null],
    );
    TestBed.resetTestingModule();
    const plain = await render(fleetIssue());
    const before = [...plain.el.querySelectorAll('*')].map((node) => node.tagName).join(' ');
    expect(plain.el.querySelector('.delivers')).toBeNull();
    TestBed.resetTestingModule();
    const delivering = await render(fleetIssue({ delivers: IDEA }));
    const line = delivering.el.querySelector('.delivers')!;
    const after = [...delivering.el.querySelectorAll('*')]
      .filter((node) => !line.contains(node))
      .map((node) => node.tagName)
      .join(' ');
    // The one line is all a delivery issue's header gains.
    expect(after).toBe(before);
  });

  it('draws no such line on an idea', async () => {
    const { el, fixture } = await render(fleetIssue({ delivers: IDEA, projectKind: 'ideas' }));
    fixture.componentRef.setInput('idea', true);
    await fixture.whenStable();
    expect(el.querySelector('.delivers')).toBeNull();
  });
});

describe('IssueHeader, on a customer’s request', () => {
  it('shows the title the customer wrote as text, never as a field to edit', async () => {
    const { el, fixture, text } = await render(fleetIssue());
    expect(el.querySelector('.title-button')).not.toBeNull();
    fixture.componentRef.setInput('requestOf', 'Request 14 of Northwind Logistics');
    await fixture.whenStable();
    expect([
      el.querySelector('.title-button'),
      text(el.querySelector('app-issue-title h1')),
    ]).toEqual([null, fleetIssue().title]);
  });
});
