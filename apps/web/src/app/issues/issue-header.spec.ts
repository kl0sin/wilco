import { TestBed } from '@angular/core/testing';
import type { Issue } from '@wilco/contracts';
import { IssueHeader } from './issue-header';
import { FLEET, fleetIssue } from './testing';

const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };

async function render(issue: Issue) {
  const fixture = TestBed.createComponent(IssueHeader);
  fixture.componentRef.setInput('issue', issue);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  fixture.componentRef.setInput('canUpdate', true);
  fixture.componentRef.setInput('canMove', true);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  return { el, text };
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
});
