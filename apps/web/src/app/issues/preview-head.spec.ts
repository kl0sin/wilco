import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PreviewHead } from './preview-head';

@Component({
  imports: [PreviewHead],
  template: `<app-preview-head
    [key]="'DSP-221'"
    [walk]="walk()"
    [open]="open()"
    (toPage)="said.push('page')"
    (dismissed)="said.push('close')"
  />`,
})
class Host {
  readonly walk = signal(true);
  readonly open = signal(true);
  readonly said: string[] = [];
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find(
      (each) => (each.getAttribute('aria-label') ?? each.textContent?.trim()) === name,
    );
  return { fixture, el, button };
}

describe('PreviewHead (issue preview plan, task 2a.3)', () => {
  it('draws the walk hint, Open DSP-221 with its ↵ cap beside it outside the button, and Close named with its key', () => {
    const { el, button } = render();
    const open = button('Open DSP-221')!;
    const close = button('Close the preview')!;
    expect([
      el.querySelector('.walk')?.textContent?.replace(/\s+/g, ' ').trim(),
      el.querySelector('.walk')?.getAttribute('aria-hidden'),
      open.getAttribute('aria-keyshortcuts'),
      open.querySelector('app-key-cap'),
      open.nextElementSibling?.tagName,
      open.nextElementSibling?.textContent,
      close.getAttribute('aria-keyshortcuts'),
    ]).toEqual(['JKwalk', 'true', 'Enter', null, 'APP-KEY-CAP', '↵', 'Escape']);
  });

  it('leaves the hint out without a walk, and Open out in the missing state', () => {
    const { fixture, el, button } = render();
    fixture.componentInstance.walk.set(false);
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect([
      el.querySelector('.walk'),
      button('Open DSP-221'),
      !!button('Close the preview'),
    ]).toEqual([null, undefined, true]);
  });

  it('sends the page for Open and close for Close', () => {
    const { fixture, button } = render();
    button('Open DSP-221')!.click();
    button('Close the preview')!.click();
    expect(fixture.componentInstance.said).toEqual(['page', 'close']);
  });
});
