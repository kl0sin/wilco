import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueListItem } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { IssueRow } from './issue-row';
import { fleetIssue, listItem, status } from './testing';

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

async function render(item: IssueListItem) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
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

describe('IssueRow', () => {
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

  it('keeps a 160-character title whole in the name, and ellipsizes it in sight', async () => {
    const title = `${'Stocktake of the northern warehouse before the quarter ends, '.repeat(3)}`
      .slice(0, 160)
      .trim();
    const { el, link } = await render(listItem(fleetIssue({ key: 'LOGISTICS1-1234', title })));
    expect(title.length).toBeGreaterThan(150);
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe(`LOGISTICS1-1234 ${title}`);
    expect(declared(el.querySelector('.title') as Element, 'text-overflow')).toContain('ellipsis');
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
});
