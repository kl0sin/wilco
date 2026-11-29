import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PreviewHead } from './preview-head';

@Component({
  imports: [PreviewHead],
  template: `<app-preview-head
    [key]="'DSP-221'"
    [walk]="walk()"
    [lanes]="lanes()"
    [open]="open()"
    [idea]="idea()"
    (toPage)="said.push('page')"
    (dismissed)="said.push('close')"
    [click]="click()"
    (chosen)="said.push($event)"
  />`,
})
class Host {
  readonly walk = signal(true);
  readonly lanes = signal(false);
  readonly open = signal(true);
  readonly idea = signal(false);
  readonly click = signal<'preview' | 'page'>('preview');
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

describe('PreviewHead, More for the preview (issue preview plan, task 2b.2)', () => {
  it('opens the menu: “A click on an issue” naming a radio group of the two values, the note outside the menu role, and sends the value picked', async () => {
    const { fixture, button } = render();
    const more = button('More for the preview')!;
    const order = [...fixture.nativeElement.querySelectorAll('button')].map(
      (each: Element) =>
        each.getAttribute('aria-label') ?? each.textContent?.replace(/\s+/g, ' ').trim(),
    );
    more.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const panel = document.querySelector('.cdk-overlay-container .choice')!;
    const group = panel.querySelector('[role="group"]')!;
    const radios = [...group.querySelectorAll('[role="menuitemradio"]')];
    expect([
      order,
      document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent?.trim(),
      radios.map((radio) => [radio.textContent?.trim(), radio.getAttribute('aria-checked')]),
      panel.querySelector('.note')?.textContent?.trim(),
      panel.querySelector('.note')?.closest('[role="menu"]'),
    ]).toEqual([
      ['Open DSP-221', 'More for the preview', 'Close the preview'],
      'A click on an issue',
      [
        ['Shows a preview', 'true'],
        ['Opens the page', 'false'],
      ],
      'Space and Alt-click always preview.',
      null,
    ]);
    (radios[1] as HTMLElement).click();
    expect(fixture.componentInstance.said).toEqual(['page']);
  });

  // Issue preview plan, task 3.1: the board's modal adds "← → lanes" to the hint, and nothing else.
  it('adds ← → lanes after J K walk on the board’s modal, and leaves both out without a walk', () => {
    const { fixture, el } = render();
    fixture.componentInstance.lanes.set(true);
    fixture.detectChanges();
    const hint = () => el.querySelector('.walk')?.textContent?.replace(/\s+/g, '');
    const lanes = hint();
    fixture.componentInstance.walk.set(false);
    fixture.detectChanges();
    expect([lanes, hint()]).toEqual(['JKwalk←→lanes', undefined]);
  });

  it('on Ideas reads “Open the idea”, keeping its ↵ cap beside it and the walk hint (design call 13)', () => {
    const { fixture, el, button } = render();
    fixture.componentInstance.idea.set(true);
    fixture.detectChanges();
    const open = button('Open the idea')!;
    expect([
      open.getAttribute('aria-keyshortcuts'),
      open.nextElementSibling?.textContent,
      el.querySelector('.walk')?.textContent?.replace(/\s+/g, ' ').trim(),
      button('Open DSP-221'),
    ]).toEqual(['Enter', '↵', 'JKwalk', undefined]);
  });
});
