import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueLink } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { LinkRow } from './link-row';
import { issueLink, status } from './testing';

const ANNA = { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null };

/** As the section draws it: the row on an li of the list. */
@Component({
  imports: [LinkRow],
  template: `<ul class="wl-list">
    <li
      appLinkRow
      [link]="link()"
      [canRemove]="canRemove()"
      [pending]="pending()"
      (remove)="removed.push($event)"
    ></li>
  </ul>`,
})
class Host {
  readonly link = input.required<IssueLink>();
  readonly canRemove = input(false);
  readonly pending = input(false);
  readonly removed: IssueLink[] = [];
}

async function render(link: IssueLink, rest: { canRemove?: boolean; pending?: boolean } = {}) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('link', link);
  fixture.componentRef.setInput('canRemove', rest.canRemove ?? false);
  fixture.componentRef.setInput('pending', rest.pending ?? false);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const li = el.querySelector('li') as HTMLLIElement;
  const a = el.querySelector('a') as HTMLAnchorElement;
  const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const description = () =>
    (a.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => text(document.getElementById(id)));
  const remove = () => el.querySelector<HTMLButtonElement>('button.remove');
  return { fixture, el, li, a, text, description, remove };
}

describe('LinkRow', () => {
  it('draws the status, the key and title in the link, and the assignee, from the list atoms', async () => {
    const { li, a, text } = await render(issueLink('DSP-212', 'blocked_by', { assignee: ANNA }));
    expect(li.querySelector('app-status-glyph')).not.toBeNull();
    expect(a.querySelector('app-issue-key')?.getAttribute('data-size')).toBe('sm');
    expect(text(a)).toBe('DSP-212 Keep the arrival window of DSP-212');
    expect(a.getAttribute('href')).toBe('/issues/DSP-212');
    expect(text(li.querySelector('app-person-label'))).toBe('Anna K.');
    expect(li.querySelector('app-issue-row, app-type-icon, app-priority-glyph')).toBeNull();
  });

  it('names an unassigned issue with the empty face', async () => {
    const { li } = await render(issueLink('DSP-212', 'blocked_by'));
    expect(li.querySelector('app-person-label')?.textContent?.trim()).toBe('Unassigned');
  });

  it('wears the list molecule: wl-row on the li, appListRow on the link', async () => {
    const { li, a } = await render(issueLink('DSP-212', 'blocked_by'));
    expect(li.classList).toContain('wl-row');
    expect(a.classList).toContain('wl-row-link');
  });

  it('describes the link by the status and the assignee', async () => {
    const { description } = await render(issueLink('DSP-212', 'blocked_by', { assignee: ANNA }));
    expect(description()).toEqual(['To do', 'Assigned to Anna K.']);
  });

  it('says Unassigned in the description when nobody has it', async () => {
    const { description } = await render(issueLink('DSP-212', 'blocked_by'));
    expect(description()).toEqual(['To do', 'Unassigned']);
  });

  // Whole words over a cut (the owner, 2026-12-05): the title wraps, 10 px over and under it with the row's 4, so a one-line row stays 44 px.
  it('wraps a long title in whole words instead of ending it in an ellipsis', async () => {
    const { a } = await render(issueLink('DSP-212', 'blocked_by'));
    const title = a.querySelector('.title')!;
    expect([
      declared(title, 'text-overflow'),
      declared(title, 'white-space'),
      declared(title, 'overflow-wrap'),
      declared(title, 'margin-block'),
    ]).toEqual(['', '', 'break-word', 'var(--space-6)']);
  });

  it('quiets the title of a done issue only', async () => {
    const open = await render(issueLink('DSP-212', 'blocked_by'));
    expect(open.a.querySelector('.title')?.classList).not.toContain('quiet');
    TestBed.resetTestingModule();
    const done = await render(issueLink('DSP-198', 'blocked_by', { done: true }));
    expect(done.a.querySelector('.title')?.classList).toContain('quiet');
    expect(done.description()[0]).toBe(status('Done').name);
  });

  it('draws Remove only when the link may be removed', async () => {
    const { remove } = await render(issueLink('DSP-212', 'blocked_by'));
    expect(remove()).toBeNull();
  });

  it('names Remove by the other key and emits the link on a press', async () => {
    const link = issueLink('DSP-212', 'blocked_by');
    const { fixture, remove } = await render(link, { canRemove: true });
    const button = remove();
    expect(button?.getAttribute('aria-label')).toBe('Remove the link to DSP-212');
    expect(button?.getAttribute('type')).toBe('button');
    expect(button?.querySelector('app-icon')?.getAttribute('name')).toBe('close');
    button?.click();
    expect(fixture.componentInstance.removed).toEqual([link]);
  });

  it('keeps a pending Remove in the tab order, aria-disabled, and emits nothing then', async () => {
    const { fixture, remove } = await render(issueLink('DSP-212', 'blocked_by'), {
      canRemove: true,
      pending: true,
    });
    const button = remove();
    expect(button?.getAttribute('aria-disabled')).toBe('true');
    expect(button?.disabled).toBe(false);
    button?.click();
    expect(fixture.componentInstance.removed).toEqual([]);
  });

  it('moves focus to its Remove', async () => {
    const { fixture, remove } = await render(issueLink('DSP-212', 'blocked_by'), {
      canRemove: true,
    });
    const row = fixture.debugElement.children[0]?.children[0]?.componentInstance as LinkRow;
    row.focusRemove();
    expect(document.activeElement).toBe(remove());
  });

  // Issue preview plan, task 4a.2: a Linked issues row is a reading place.
  it('marks its link as a reading place with the other end’s key', async () => {
    const { a } = await render(issueLink('FLT-212', 'blocked_by'));
    expect(a.dataset['peek']).toBe('FLT-212');
  });
});
