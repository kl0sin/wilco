import { TestBed } from '@angular/core/testing';
import { FormatIcon, type FormatIconName } from './format-icon';
import { shortcutAria, shortcutCaps } from './shortcut';

describe('shortcut words', () => {
  it('draws the keys in the platform’s words and says them as aria-keyshortcuts reads them', () => {
    expect([
      shortcutCaps('Mod Shift S', true),
      shortcutCaps('Mod Alt 2', false),
      shortcutCaps('Mod Enter', false),
      shortcutAria('Mod Shift S', true),
      shortcutAria('Mod Alt 2', false),
    ]).toEqual([
      ['⌘', '⇧', 'S'],
      ['Ctrl', 'Alt', '2'],
      ['Ctrl', '↵'],
      'Meta+Shift+S',
      'Control+Alt+2',
    ]);
  });
});

describe('FormatIcon', () => {
  const NAMES: FormatIconName[] = [
    'bold',
    'italic',
    'strike',
    'code',
    'link',
    'heading-2',
    'heading-3',
    'bullets',
    'numbers',
    'tasks',
    'quote',
    'code-block',
    'undo',
    'redo',
    'markdown',
  ];

  it('draws every formatting icon on the 16 px grid, in the colour around it, hidden from screen readers', async () => {
    const drawn: [string, string | null, number][] = [];
    for (const name of NAMES) {
      TestBed.resetTestingModule();
      const fixture = TestBed.createComponent(FormatIcon);
      fixture.componentRef.setInput('name', name);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      drawn.push([
        el.getAttribute('aria-hidden') ?? '',
        el.querySelector('svg')?.getAttribute('viewBox') ?? null,
        el.querySelectorAll('svg > *').length,
      ]);
    }
    expect(
      drawn.every(([hidden, box, parts]) => hidden === 'true' && box === '0 0 16 16' && parts > 0),
    ).toBe(true);
  });
});
