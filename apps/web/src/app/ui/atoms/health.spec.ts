import { TestBed } from '@angular/core/testing';
import { Health, type HealthMark } from './health';

async function render(health: HealthMark) {
  const fixture = TestBed.createComponent(Health);
  fixture.componentRef.setInput('health', health);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, words: el.textContent?.replace(/\s+/g, ' ').trim() };
}

describe('Health', () => {
  it.each([
    ['on_track', 'On track', 'on'],
    ['at_risk', 'At risk', 'risk'],
    ['off_track', 'Off track', 'off'],
  ] as const)(
    'draws %s as its dial and its word, the dial hidden from screen readers',
    async (health, word, dial) => {
      const { el, words } = await render(health);
      const svg = el.querySelector('svg');
      expect([
        words,
        el.dataset['health'],
        svg?.dataset['dial'],
        svg?.closest('[aria-hidden="true"]') !== null,
        el.querySelector('app-status-glyph'),
      ]).toEqual([word, health, dial, true, null]);
    },
  );

  it('draws a shipped idea with the done status’s dial and a declined one with the closed status’s, as their stage shows elsewhere', async () => {
    const shipped = await render('shipped');
    expect([
      shipped.words,
      shipped.el.dataset['health'],
      shipped.el.querySelector('app-status-glyph svg')?.getAttribute('data-glyph'),
    ]).toEqual(['Shipped', 'shipped', 'st-done']);
    TestBed.resetTestingModule();
    const declined = await render('not_doing');
    expect([
      declined.words,
      declined.el.dataset['health'],
      declined.el.querySelector('app-status-glyph svg')?.getAttribute('data-glyph'),
    ]).toEqual(['Not doing', 'not_doing', 'st-closed']);
  });

  it('says "No update yet" in words alone, with no dial, where an idea has none', async () => {
    const { el, words } = await render(null);
    expect([words, el.dataset['health'], el.querySelector('svg')]).toEqual([
      'No update yet',
      'none',
      null,
    ]);
  });

  it('keeps its dial and word on one line and lets a narrow cell cut the word, not wrap it', async () => {
    const { el } = await render('off_track');
    expect([
      getComputedStyle(el).whiteSpace,
      getComputedStyle(el.querySelector('span') as Element).textOverflow,
    ]).toEqual(['nowrap', 'ellipsis']);
  });
});
