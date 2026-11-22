import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmptyState } from './empty-state';

@Component({
  imports: [EmptyState],
  template: `
    <app-empty-state
      heading="Start with your first project"
      i18n-heading
      lead="A project holds the issues of one team."
      i18n-lead
    >
      @if (mayCreate()) {
        <a href="/projects/new" i18n>New project</a>
      }
    </app-empty-state>
  `,
})
class Host {
  readonly mayCreate = signal(true);
}

describe('EmptyState', () => {
  it('names what is empty in an h2 under the page’s h1, says what to do, and holds the action', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([
      el.querySelector('h1'),
      el.querySelector('h2')?.textContent?.trim(),
      el.querySelector('p')?.textContent?.trim(),
      el.querySelector('a')?.textContent?.trim(),
      el.querySelector('app-mark')?.getAttribute('aria-hidden'),
    ]).toEqual([
      null,
      'Start with your first project',
      'A project holds the issues of one team.',
      'New project',
      'true',
    ]);
    fixture.componentInstance.mayCreate.set(false);
    await fixture.whenStable();
    expect([el.querySelector('h2')?.textContent?.trim(), el.querySelector('a')]).toEqual([
      'Start with your first project',
      null,
    ]);
  });

  it('says one sentence, without a heading, when none is given', async () => {
    @Component({
      imports: [EmptyState],
      template: `<app-empty-state lead="Nothing matches these filters." i18n-lead
        ><button type="button" i18n>Clear filters</button></app-empty-state
      >`,
    })
    class Plain {}
    const fixture = TestBed.createComponent(Plain);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([
      el.querySelector('h2'),
      el.querySelector('p')?.textContent?.trim(),
      el.querySelector('p')?.classList.contains('alone'),
      el.querySelector('button')?.textContent?.trim(),
    ]).toEqual([null, 'Nothing matches these filters.', true, 'Clear filters']);
  });
});
