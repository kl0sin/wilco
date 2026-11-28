import { TestBed } from '@angular/core/testing';
import type { EpicColor } from '@wilco/contracts';
import { TypeLabel } from './type-label';

async function render(type: { name: string; icon: string }, color?: EpicColor | null) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(TypeLabel);
  fixture.componentRef.setInput('type', type);
  if (color !== undefined) fixture.componentRef.setInput('color', color);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('TypeLabel', () => {
  it.each([
    ['Task', 'task', 'task'],
    ['Bug', 'bug', 'bug'],
    ['Epic', 'epic', 'epic'],
    ['Story', 'story', 'task'],
  ])('shows the glyph and the name for every value: %s', async (name, icon, drawn) => {
    const el = await render({ name, icon });
    expect([el.querySelector('svg')?.getAttribute('data-icon'), el.textContent?.trim()]).toEqual([
      drawn,
      name,
    ]);
    // The icon's own name would say the type twice: the label's text names it once.
    expect(el.querySelector('app-type-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws one epic’s glyph in its colour, the default one when it has none, and a type on its own in its tone', async () => {
    const tone = (el: HTMLElement) =>
      el.querySelector<SVGElement>('svg')?.style.getPropertyValue('--type-icon-tone');
    const epic = { name: 'Epic', icon: 'epic' };
    expect([
      tone(await render(epic, 'moss')),
      tone(await render(epic, null)),
      tone(await render(epic)),
    ]).toEqual(['var(--epic-moss-ink)', 'var(--epic-indigo-ink)', '']);
  });
});
