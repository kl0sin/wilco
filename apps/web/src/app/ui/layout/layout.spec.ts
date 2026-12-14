import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Page, type PageWidth } from './page';
import { Split } from './split';
import { Stage } from './stage';

@Component({
  imports: [Page, Split, Stage],
  template: `
    <app-page [width]="width()">
      <app-split>
        <form main aria-label="Create" i18n-aria-label></form>
        <aside aside aria-label="Next" i18n-aria-label></aside>
      </app-split>
    </app-page>
    <app-stage>
      <span backdrop id="rings"></span>
      <section aria-label="Sign in" i18n-aria-label></section>
      <footer foot id="foot"></footer>
    </app-stage>
  `,
})
class Host {
  readonly width = signal<PageWidth>('workspace');
}

describe('layout primitives', () => {
  it('Page takes the width it is given, workspace unless told otherwise, and is not a landmark', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const page = (fixture.nativeElement as HTMLElement).querySelector('app-page');
    const widths: (string | null | undefined)[] = [page?.getAttribute('data-width')];
    for (const width of ['reading', 'settings'] as const) {
      fixture.componentInstance.width.set(width);
      await fixture.whenStable();
      widths.push(page?.getAttribute('data-width'));
    }
    expect([widths, page?.getAttribute('role')]).toEqual([
      ['workspace', 'reading', 'settings'],
      null,
    ]);
  });

  it('Split keeps the main column before the aside, in the DOM and so in reading order', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const split = (fixture.nativeElement as HTMLElement).querySelector('app-split');
    expect(
      [...(split?.querySelectorAll('[aria-label]') ?? [])].map((node) => node.tagName),
    ).toEqual(['FORM', 'ASIDE']);
  });

  it('Stage puts the backdrop first, then the content, then the foot', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const stage = (fixture.nativeElement as HTMLElement).querySelector('app-stage');
    const order = [...(stage?.querySelectorAll('#rings, section, #foot') ?? [])].map(
      (node) => node.id || node.tagName,
    );
    expect(order).toEqual(['rings', 'SECTION', 'foot']);
  });
});
