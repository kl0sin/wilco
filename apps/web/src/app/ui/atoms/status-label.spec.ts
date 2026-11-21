import { TestBed } from '@angular/core/testing';
import { StatusLabel } from './status-label';

async function render(status: { name: string; color: string }) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(StatusLabel);
  fixture.componentRef.setInput('status', status);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('StatusLabel', () => {
  it('keeps a status glyph and its name on one line', async () => {
    const el = await render({ name: 'Ready for QA', color: 'st-readyqa' });
    // The host is the nowrap run: glyph and name never split (audit 1.5).
    expect(getComputedStyle(el).whiteSpace).toBe('nowrap');
    expect([...el.children].map((child) => child.tagName.toLowerCase())).toEqual([
      'app-status-glyph',
      'span',
    ]);
  });

  it('lets a long name end in an ellipsis instead of widening its cell, glyph and name still on one line', async () => {
    const el = await render({
      name: 'Waiting for the supplier to confirm the delivery',
      color: 'st-progress',
    });
    const name = el.querySelector('span');
    expect([
      getComputedStyle(el).whiteSpace,
      name && getComputedStyle(name).overflow,
      name && getComputedStyle(name).textOverflow,
      name?.textContent,
    ]).toEqual([
      'nowrap',
      'hidden',
      'ellipsis',
      'Waiting for the supplier to confirm the delivery',
    ]);
  });

  it.each([
    ['To do', 'st-todo'],
    ['Reopened', 'st-reopened'],
    ['In progress', 'st-progress'],
    ['Code review', 'st-review'],
    ['Ready for QA', 'st-readyqa'],
    ['In QA', 'st-inqa'],
    ['Done', 'st-done'],
    ['Closed', 'st-closed'],
  ])('names nothing by colour alone: %s', async (name, color) => {
    const el = await render({ name, color });
    expect([
      el.textContent?.trim(),
      el.querySelector('svg')?.getAttribute('data-glyph'),
      el.querySelector('svg')?.getAttribute('aria-hidden'),
    ]).toEqual([name, color, 'true']);
  });
});
