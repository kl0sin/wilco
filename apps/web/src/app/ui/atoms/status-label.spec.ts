import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StatusLabel } from './status-label';

/** A sentence as the activity sets it (activity-list.ts `.value`). */
@Component({
  imports: [StatusLabel],
  template: `<p i18n>moved this to <app-status-label [status]="status" /></p>`,
  styles: `
    app-status-label {
      --value-label-display: inline;
      --value-label-white-space: normal;
    }
  `,
})
class InSentence {
  protected readonly status = {
    name: 'Waiting for the customer’s security review, round two',
    color: 'st-progress',
  };
}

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

  it('runs in a sentence: inline, the name wrapping between its words, the glyph kept with the first one by the host', async () => {
    TestBed.resetTestingModule();
    const fixture = TestBed.createComponent(InSentence);
    await fixture.whenStable();
    const label = (fixture.nativeElement as HTMLElement).querySelector(
      'app-status-label',
    ) as HTMLElement;
    const name = label.querySelector('span') as HTMLElement;
    expect([
      getComputedStyle(label).display,
      getComputedStyle(label).whiteSpace,
      getComputedStyle(name).whiteSpace,
    ]).toEqual(['inline', 'nowrap', 'normal']);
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
