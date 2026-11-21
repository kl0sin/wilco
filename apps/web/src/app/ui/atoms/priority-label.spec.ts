import { TestBed } from '@angular/core/testing';
import { PRIORITY_NAMES, PriorityLabel } from './priority-label';

async function render(priority: string) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(PriorityLabel);
  fixture.componentRef.setInput('priority', priority);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('PriorityLabel', () => {
  it.each([
    ['highest', 'Highest', 'danger'],
    ['high', 'High', 'strong'],
    ['medium', 'Medium', 'quiet'],
    ['low', 'Low', 'quiet'],
    ['lowest', 'Lowest', 'quiet'],
  ])('shows the glyph and the name for every value: %s', async (priority, name, tone) => {
    const el = await render(priority);
    const svg = el.querySelector('svg');
    expect([
      svg?.getAttribute('data-glyph'),
      svg?.getAttribute('aria-hidden'),
      svg?.getAttribute('data-tone'),
      svg?.querySelectorAll('path').length,
      el.textContent?.trim(),
    ]).toEqual([priority, 'true', tone, 1, name]);
  });

  it('falls back to the raw text without a glyph for a value it does not know', async () => {
    const el = await render('urgent');
    expect([el.querySelector('svg'), el.textContent?.trim()]).toEqual([null, 'urgent']);
  });

  it('names the five priorities', () => {
    expect(PRIORITY_NAMES).toEqual({
      highest: 'Highest',
      high: 'High',
      medium: 'Medium',
      low: 'Low',
      lowest: 'Lowest',
    });
  });
});
