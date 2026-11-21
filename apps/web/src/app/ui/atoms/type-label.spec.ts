import { TestBed } from '@angular/core/testing';
import { TypeLabel } from './type-label';

async function render(type: { name: string; icon: string }) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(TypeLabel);
  fixture.componentRef.setInput('type', type);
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
});
