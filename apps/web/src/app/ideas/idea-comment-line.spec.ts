import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Issue, PersonRef } from '@wilco/contracts';
import { CommentComposer } from '../issues/comment-composer';
import { DESCRIPTION_EDITOR } from '../issues/description-field';
import { IssueStore } from '../issues/issue.store';

// The Comments row's read-only line on an idea's page says the board's words, as the list's reader line does; an ordinary issue's page keeps its own (issues/comment-composer.spec.ts).
const ANNA: PersonRef = {
  id: '019aa0c0-0000-7000-8000-000000000001',
  name: 'Anna K.',
  image: null,
};

@Component({
  imports: [CommentComposer],
  template: `<app-comment-composer [person]="person" [may]="may()" [projectName]="'Ideas'" />`,
})
class Host {
  readonly person = ANNA;
  readonly may = signal<'write' | 'viewer' | 'archived'>('viewer');
}

async function line(kind: Issue['projectKind'] | null, may: 'viewer' | 'archived' = 'viewer') {
  TestBed.configureTestingModule({
    providers: [
      { provide: DESCRIPTION_EDITOR, useValue: () => new Promise<never>(() => undefined) },
      ...(kind
        ? [{ provide: IssueStore, useValue: { issue: signal({ projectKind: kind }) } }]
        : []),
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.may.set(may);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement)
    .querySelector('.read-only')
    ?.textContent?.replace(/\s+/g, ' ')
    .trim();
}

describe('the Comments row’s read-only line on an idea', () => {
  it('says the board’s words to a reader not on the board', async () => {
    expect(await line('ideas')).toBe(
      'You can read Ideas. Anyone on the board can add you to comment.',
    );
  });

  it('keeps the issue page’s words on a delivery issue, and where no issue is known', async () => {
    expect(await line('delivery')).toBe('You can read Ideas. Members can comment.');
    TestBed.resetTestingModule();
    expect(await line(null)).toBe('You can read Ideas. Members can comment.');
  });

  it('keeps the archived sentence on an idea', async () => {
    expect(await line('ideas', 'archived')).toBe(
      'Ideas is archived. Its comments can be read, not changed.',
    );
  });
});
