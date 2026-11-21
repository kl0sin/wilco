import { TestBed } from '@angular/core/testing';
import type { Size } from '@wilco/contracts';
import { SizeLabel } from './size-label';

async function render(size: Size | null, name?: string, more: Record<string, unknown> = {}) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(SizeLabel);
  fixture.componentRef.setInput('size', size);
  if (name !== undefined) fixture.componentRef.setInput('name', name);
  for (const [input, value] of Object.entries(more)) fixture.componentRef.setInput(input, value);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}
const chip = (el: HTMLElement) => el.querySelector('app-size-chip [role="img"]');
const name = (el: HTMLElement) => el.querySelector('.name');

describe('SizeLabel', () => {
  it('shows the chip and the size by name', async () => {
    const el = await render('L', 'Large');
    expect([
      chip(el)?.getAttribute('aria-label'),
      name(el)?.textContent?.trim(),
      name(el)?.classList.contains('none'),
    ]).toEqual(['Size L', 'Large', false]);
  });

  it('says None in the quiet colour without a chip for no size', async () => {
    const el = await render(null, 'None');
    expect([chip(el), name(el)?.textContent?.trim(), name(el)?.classList.contains('none')]).toEqual(
      [null, 'None', true],
    );
  });

  it('shows the chip alone when told, as the rail draws a size, and still says None for none', async () => {
    const el = await render('XL', 'Extra large', { chipOnly: true });
    expect([chip(el)?.getAttribute('aria-label'), name(el)]).toEqual(['Size XL', null]);
    const none = await render(null, 'None', { chipOnly: true });
    expect(name(none)?.textContent?.trim()).toBe('None');
  });

  it('names a size and no size in its own words when no name is given', async () => {
    const large = await render('L');
    const none = await render(null, undefined, { chipOnly: true });
    expect([name(large)?.textContent?.trim(), name(none)?.textContent?.trim()]).toEqual([
      'Large',
      'None',
    ]);
  });

  it('lets a long name end in an ellipsis on its line, the whole name still in the text', async () => {
    const words = 'Very large – needs splitting into smaller tasks';
    const el = await render('XL', words);
    const text = name(el) as HTMLElement;
    expect([
      getComputedStyle(text).overflow,
      getComputedStyle(text).textOverflow,
      text.textContent,
    ]).toEqual(['hidden', 'ellipsis', words]);
  });
});
