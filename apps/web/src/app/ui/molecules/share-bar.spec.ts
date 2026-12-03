import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ChildCounts } from '@wilco/contracts';
import { ShareBar } from './share-bar';

@Component({
  imports: [ShareBar],
  template: `<app-share-bar [counts]="counts()" />`,
})
class Host {
  readonly counts = signal<ChildCounts>({ todo: 4, inProgress: 2, done: 4 });
}

describe('ShareBar', () => {
  async function render(counts: ChildCounts) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.counts.set(counts);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }
  const said = (el: HTMLElement) => {
    const share = el.querySelector('.share')!;
    return [
      share.getAttribute('role'),
      share.getAttribute('aria-label'),
      share.textContent?.trim(),
      el.querySelector('.bar')?.getAttribute('aria-hidden') ?? null,
    ];
  };

  it('is one image named by both shares, the words beside it hidden from a screen reader', async () => {
    expect(said(await render({ todo: 4, inProgress: 2, done: 4 }))).toEqual([
      'img',
      '40% done, 20% in progress',
      '40% done',
      'true',
    ]);
  });

  it('floors, never says 0 % of a share above zero, and 100 % only when every issue is done', async () => {
    expect(said(await render({ todo: 1, inProgress: 0, done: 299 }))[1]).toBe(
      '99% done, 0% in progress',
    );
    expect(said(await render({ todo: 299, inProgress: 1, done: 0 }))[1]).toBe(
      '0% done, 1% in progress',
    );
    expect(said(await render({ todo: 0, inProgress: 0, done: 3 }))[1]).toBe(
      '100% done, 0% in progress',
    );
  });

  it('says "No issues yet" with no issues, and draws no bar', async () => {
    expect(said(await render({ todo: 0, inProgress: 0, done: 0 }))).toEqual([
      null,
      null,
      'No issues yet',
      null,
    ]);
  });
});
