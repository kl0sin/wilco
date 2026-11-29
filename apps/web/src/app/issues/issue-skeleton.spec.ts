import { TestBed } from '@angular/core/testing';
import { declared } from '../ui/atoms/testing';
import { IssueSkeleton } from './issue-skeleton';

async function render(part: 'all' | 'body' = 'all') {
  const fixture = TestBed.createComponent(IssueSkeleton);
  fixture.componentRef.setInput('part', part);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('IssueSkeleton', () => {
  it('draws only what stands under the header with part body, its cards waiting out the busy delay themselves (issue preview plan, task 2b.1)', async () => {
    const el = await render('body');
    expect([
      [...el.children].map((part) => part.classList[0]),
      el.classList.contains('body-only'),
    ]).toEqual([['rail', 'body'], true]);
  });
  it('draws the header, the eight rail rows, the description and two activity rows on the page’s areas, with no text', async () => {
    const el = await render();
    expect([
      [...el.children].map((part) => part.classList[0]),
      el.querySelectorAll('.rail .row').length,
      el.querySelectorAll('.description .line').length,
      el.querySelectorAll('.entry').length,
      el.textContent?.trim(),
    ]).toEqual([['head', 'rail', 'body'], 8, 3, 2, '']);
  });
  it('draws what the page shows under 640 too: the closed Details with its two summary lines, and each entry’s time with its sentence', async () => {
    const el = await render();
    expect([
      el.querySelectorAll('.rail .summary .wl-skeleton').length,
      [...el.querySelectorAll('.entry')].map((entry) =>
        [...(entry.querySelector('.text')?.children ?? [])].map((part) => part.classList[1]),
      ),
    ]).toEqual([
      2,
      [
        ['sentence', 'time'],
        ['sentence', 'time'],
      ],
    ]);
  });
  it('starts the rail’s values where the rail’s own values start, and draws the time as wide as frame 01', async () => {
    const el = await render();
    expect([
      declared(el.querySelector('.rail .row')!, 'gap'),
      declared(el.querySelector('.time')!, 'inline-size'),
    ]).toEqual(['var(--space-32)', 'var(--issue-skeleton-time)']);
  });
});
