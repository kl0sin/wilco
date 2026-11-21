import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LinkDirective, type LinkTone } from './link';

@Component({
  imports: [LinkDirective],
  template: `
    <a appLink href="/" id="plain" i18n>All projects</a>
    <a appLink [tone]="tone()" href="/" id="toned" i18n>All projects</a>
    <button appLink type="button" (click)="clicked = clicked + 1" i18n>Show more</button>
  `,
})
class Host {
  readonly tone = signal<LinkTone>('quiet');
  clicked = 0;
}

describe('LinkDirective', () => {
  it('is the default tone unless told otherwise, on a link or a button, and keeps the element', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const classes = (selector: string) => [...(el.querySelector(selector)?.classList ?? [])];
    expect([classes('#plain'), classes('#toned'), classes('button')]).toEqual([
      ['wl-link'],
      ['wl-link', 'wl-link--quiet'],
      ['wl-link'],
    ]);
    // The crumb is quiet, without the underline until hovered.
    fixture.componentInstance.tone.set('crumb');
    await fixture.whenStable();
    expect(classes('#toned')).toEqual(['wl-link', 'wl-link--quiet', 'wl-link--crumb']);
    fixture.componentInstance.tone.set('default');
    await fixture.whenStable();
    expect(classes('#toned')).toEqual(['wl-link']);
    el.querySelector('button')?.click();
    expect([
      el.querySelector('#plain')?.getAttribute('href'),
      fixture.componentInstance.clicked,
    ]).toEqual(['/', 1]);
  });
  it('paints the danger tone from its tokens, without turning quiet', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.tone.set('danger');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([...(el.querySelector('#toned')?.classList ?? [])]).toEqual([
      'wl-link',
      'wl-link--danger',
    ]);
  });
});
