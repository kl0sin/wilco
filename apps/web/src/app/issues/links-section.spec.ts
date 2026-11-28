import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueLink, LinkAs, ProjectListItem } from '@wilco/contracts';
import { LinksSection } from './links-section';
import { issueLink, listedProject } from './testing';

const ISSUE = { id: '019aa0c0-0000-7000-8000-000000000449', key: 'FLT-449' };
const FLEET_LISTED = listedProject('FLT', 'Fleet');
const DEPOT_READ = listedProject('DPF', 'Depot floor', { role: 'Viewer' });
const DISPATCH = listedProject('DSP', 'Dispatch');
const ARCHIVED = listedProject('ARC', 'Old routes', { archivedAt: '2026-11-01T08:00:00.000Z' });

/** Two links of a group, oldest first, as the API answers them: open before done. */
const FEW: IssueLink[] = [
  issueLink('FLT-212', 'blocked_by'),
  issueLink('FLT-198', 'blocked_by', { done: true }),
  issueLink('FLT-230', 'duplicated_by', { done: true }),
  issueLink('FLT-209', 'relates'),
];

async function render(
  links: readonly IssueLink[],
  rest: {
    canLink?: boolean;
    projects?: readonly ProjectListItem[] | null;
    open?: boolean;
    pending?: ReadonlySet<string>;
  } = {},
) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(LinksSection);
  const set = (name: string, value: unknown) => fixture.componentRef.setInput(name, value);
  set('issue', ISSUE);
  set('links', links);
  set('canLink', rest.canLink ?? true);
  set('projects', rest.projects === undefined ? [FLEET_LISTED] : rest.projects);
  set('recent', []);
  set('open', rest.open ?? false);
  if (rest.pending) set('pending', rest.pending);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const groups = () =>
    [...el.querySelectorAll('h3')].map((h3) => {
      const list = el.querySelector(`ul[aria-labelledby="${h3.id}"]`);
      return [
        text(h3),
        [...(list?.querySelectorAll('li app-issue-key') ?? [])].map((key) => text(key)),
      ];
    });
  const button = () => el.querySelector<HTMLButtonElement>('.head button');
  const removes = () =>
    [...el.querySelectorAll<HTMLButtonElement>('button.remove')].map((each) =>
      each.getAttribute('aria-label'),
    );
  return { fixture, el, set, text, groups, button, removes };
}

describe('LinksSection', () => {
  it('draws the groups in the page’s order, each only when it has a link, each list named by its label', async () => {
    const { groups, el } = await render([
      issueLink('FLT-301', 'relates'),
      issueLink('FLT-302', 'duplicated_by'),
      issueLink('FLT-303', 'duplicates'),
      issueLink('FLT-304', 'blocks'),
      issueLink('FLT-305', 'blocked_by'),
    ]);
    expect(groups()).toEqual([
      ['Blocked by', ['FLT-305']],
      ['Blocks', ['FLT-304']],
      ['Duplicates', ['FLT-303']],
      ['Duplicated by', ['FLT-302']],
      ['Relates to', ['FLT-301']],
    ]);
    expect(el.querySelectorAll('ul.wl-list').length).toBe(5);
  });

  it('leaves the delivers wordings out, which the idea’s page and the line under the title draw (Ideas plan call 5)', async () => {
    const { groups, el } = await render([
      issueLink('FLT-301', 'relates'),
      issueLink('IDEA-3', 'delivers'),
      issueLink('FLT-302', 'delivered_by'),
    ]);
    expect(groups()).toEqual([['Relates to', ['FLT-301']]]);
    expect(el.textContent).not.toContain('IDEA-3');
    TestBed.resetTestingModule();
    const only = await render([issueLink('IDEA-3', 'delivers')], { canLink: false });
    expect([only.el.children.length, only.el.classList.contains('gone')]).toEqual([0, true]);
  });

  it('puts the open issues of a group before the done ones, each part in the order given', async () => {
    const { groups } = await render([
      issueLink('FLT-198', 'blocked_by', { done: true }),
      issueLink('FLT-212', 'blocked_by'),
      issueLink('FLT-213', 'blocked_by'),
    ]);
    expect(groups()).toEqual([['Blocked by', ['FLT-212', 'FLT-213', 'FLT-198']]]);
  });

  it('draws “Blocked by” in the blocked colour while one of its issues is open, and quiet once all are done', async () => {
    const open = await render(FEW);
    expect(open.el.querySelector('h3')?.classList.contains('blocked')).toBe(true);
    expect(
      [...open.el.querySelectorAll('h3')].filter((h3) => h3.classList.contains('blocked')),
    ).toHaveLength(1);
    TestBed.resetTestingModule();
    const done = await render([issueLink('FLT-198', 'blocked_by', { done: true })]);
    expect(done.el.querySelector('h3')?.classList.contains('blocked')).toBe(false);
  });

  it('shows the heading, the lead and the button with no links, and no card', async () => {
    const { el, text, button } = await render([]);
    expect([
      text(el.querySelector('h2')),
      text(el.querySelector('p.lead')),
      text(button()),
      el.querySelector('.wl-card'),
    ]).toEqual([
      'Linked issues',
      'What this issue waits for, blocks or repeats.',
      'Link an issue',
      null,
    ]);
  });

  it('draws the card under the lead with only the picker in it when the picker opens with no links', async () => {
    const { el, text } = await render([], { open: true });
    const card = el.querySelector('.wl-card');
    expect([
      text(el.querySelector('p.lead')),
      card?.querySelector('app-link-picker') !== null,
      card?.querySelectorAll('ul.wl-list').length,
      card?.classList.contains('under-lead'),
    ]).toEqual(['What this issue waits for, blocks or repeats.', true, 0, true]);
  });

  it('draws nothing for a person who may not link when there is no link, and takes no room', async () => {
    const { el } = await render([], { canLink: false });
    expect([el.children.length, el.classList.contains('gone')]).toEqual([0, true]);
  });

  it('shows a Viewer the heading and the rows, with no button, no Remove and no lead', async () => {
    const { el, text, button, removes, groups } = await render(FEW, { canLink: false });
    expect([
      text(el.querySelector('h2')),
      button(),
      removes(),
      el.querySelector('p.lead'),
      groups().length,
    ]).toEqual(['Linked issues', null, [], null, 3]);
    expect(
      (el.querySelector('.wl-card') as HTMLElement).style.getPropertyValue('--links-remove'),
    ).toBe('0px');
  });

  it('offers Remove on rows of this project, and of another only where the person may change issues', async () => {
    const links: IssueLink[] = [
      issueLink('FLT-212', 'blocked_by'),
      issueLink('DSP-41', 'blocked_by'),
      issueLink('DPF-42', 'blocks'),
      issueLink('ARC-3', 'relates'),
      issueLink('QA-7', 'relates'),
    ];
    const { removes } = await render(links, {
      projects: [FLEET_LISTED, DISPATCH, DEPOT_READ, ARCHIVED],
    });
    expect(removes()).toEqual(['Remove the link to FLT-212', 'Remove the link to DSP-41']);
  });

  it('offers no Remove on a row of another project while the project list is not there, and keeps it on this project’s rows', async () => {
    const { removes } = await render(
      [issueLink('FLT-212', 'blocked_by'), issueLink('DSP-41', 'blocks')],
      { projects: null },
    );
    expect(removes()).toEqual(['Remove the link to FLT-212']);
  });

  it('names the button and its key cap, closed and open, and points it at the picker while open', async () => {
    const { button, el, set, fixture, text } = await render(FEW);
    const cap = () => text(el.querySelector('.head app-key-cap'));
    expect([
      text(button()),
      cap(),
      button()?.getAttribute('aria-expanded'),
      button()?.getAttribute('aria-controls'),
      button()?.getAttribute('aria-keyshortcuts'),
      el.querySelector('app-link-picker'),
    ]).toEqual(['Link an issue', 'L', 'false', null, 'L', null]);
    set('open', true);
    await fixture.whenStable();
    const picker = el.querySelector('app-link-picker');
    expect([
      text(button()),
      cap(),
      button()?.getAttribute('aria-expanded'),
      button()?.getAttribute('aria-controls') === picker?.id && !!picker?.id,
      button()?.getAttribute('aria-keyshortcuts'),
    ]).toEqual(['Done linking', 'Esc', 'true', true, 'Escape']);
  });

  it('says no number anywhere: no count in the heading, the labels or the lead', async () => {
    const { el } = await render(FEW);
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('app-issue-key, .title, .tw\\:sr-only').forEach((node) => node.remove());
    expect(copy.textContent).not.toMatch(/\d/);
  });

  it('rounds only the card’s own corners: the last list takes the card’s foot while no picker is under it', async () => {
    const { el, set, fixture } = await render(FEW);
    const last = () =>
      [...el.querySelectorAll('ul.wl-list')].map((ul) => ul.classList.contains('last'));
    expect(last()).toEqual([false, false, true]);
    set('open', true);
    await fixture.whenStable();
    expect(last()).toEqual([false, false, false]);
  });

  it('emits the button’s toggled, a row’s remove, and the picker’s pick and query', async () => {
    const { fixture, el, button } = await render(FEW, { open: true });
    const seen: unknown[] = [];
    fixture.componentInstance.toggled.subscribe(() => seen.push('toggle'));
    fixture.componentInstance.remove.subscribe((link) => seen.push(`remove ${link.issue.key}`));
    fixture.componentInstance.query.subscribe((text) => seen.push(`query ${text}`));
    fixture.componentInstance.link.subscribe(({ as, key }: { as: LinkAs; key: string }) =>
      seen.push(`link ${as} ${key}`),
    );
    button()?.click();
    el.querySelector<HTMLButtonElement>('button.remove')?.click();
    const field = el.querySelector<HTMLInputElement>('input[role="combobox"]') as HTMLInputElement;
    field.value = 'FLT-5';
    field.dispatchEvent(new Event('input'));
    expect(seen).toEqual(['toggle', 'remove FLT-212', 'query FLT-5']);
  });

  it('closes the picker with Escape from anywhere in the section, and leaves Escape alone while it is closed', async () => {
    const { fixture, el, button, set } = await render(FEW, { open: true });
    let toggles = 0;
    fixture.componentInstance.toggled.subscribe(() => toggles++);
    const escape = (target: Element | null) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      target?.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const field = el.querySelector<HTMLInputElement>('input[role="combobox"]') as HTMLInputElement;
    field.value = 'FLT-5';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    // The field clears its text first, and that is all.
    escape(field);
    await fixture.whenStable();
    expect([toggles, field.value]).toEqual([0, '']);
    expect([
      escape(button()),
      escape(el.querySelector('input[type="radio"][value="blocks"]')),
      escape(el.querySelector('button.remove')),
    ]).toEqual([true, true, true]);
    expect(toggles).toBe(3);
    set('open', false);
    await fixture.whenStable();
    expect([escape(button()), toggles]).toEqual([false, 3]);
  });

  it('keeps the chosen wording when the picker closes and opens again', async () => {
    const { el, set, fixture } = await render(FEW, { open: true });
    el.querySelector<HTMLInputElement>('input[type="radio"][value="blocks"]')?.dispatchEvent(
      new Event('change'),
    );
    set('open', false);
    await fixture.whenStable();
    set('open', true);
    await fixture.whenStable();
    expect(el.querySelector<HTMLInputElement>('input[type="radio"][value="blocks"]')?.checked).toBe(
      true,
    );
  });

  it('marks a row pending an Undo as inert', async () => {
    const pending = new Set([FEW[0]?.id ?? '']);
    const { el } = await render(FEW, { pending });
    expect(
      [...el.querySelectorAll('button.remove')].map((each) => each.getAttribute('aria-disabled')),
    ).toEqual(['true', null, null, null]);
  });

  it('focuses its button, a row’s Remove and the picker’s field', async () => {
    const { fixture, el } = await render(FEW, { open: true });
    fixture.componentInstance.focusRemove(FEW[3]?.id ?? '');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove the link to FLT-209');
    fixture.componentInstance.focusField();
    expect(document.activeElement).toBe(el.querySelector('input[role="combobox"]'));
    fixture.componentInstance.focusButton();
    expect(document.activeElement).toBe(el.querySelector('.head button'));
  });
});
