import { TestBed } from '@angular/core/testing';
import { StatusFlow } from './status-flow';

describe('StatusFlow', () => {
  it('lists the statuses in order, each a glyph and its name, never colour alone', async () => {
    const fixture = TestBed.createComponent(StatusFlow);
    fixture.componentRef.setInput('statuses', [
      { name: 'To do', color: 'st-todo' },
      { name: 'In progress', color: 'st-progress' },
      { name: 'Done', color: 'st-done' },
    ]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const list = el.querySelector('[role="list"]');
    // No name of its own: inside a tile the list is part of the radio's description, and an aria-label would replace the status names there.
    expect(list?.hasAttribute('aria-label')).toBe(false);
    const items = [...el.querySelectorAll('[role="listitem"]')];
    expect(items.map((item) => item.textContent?.trim())).toEqual(['To do', 'In progress', 'Done']);
    expect(items.every((item) => item.querySelector('app-status-glyph svg'))).toBe(true);
  });
  it('lists nothing for no statuses', async () => {
    const fixture = TestBed.createComponent(StatusFlow);
    fixture.componentRef.setInput('statuses', []);
    await fixture.whenStable();
    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll('[role="listitem"]'),
    ).toHaveLength(0);
  });
  it('draws an arrow between two statuses when asked, hidden from screen readers', async () => {
    const fixture = TestBed.createComponent(StatusFlow);
    fixture.componentRef.setInput('statuses', [
      { name: 'To do', color: 'st-todo' },
      { name: 'Done', color: 'st-done' },
    ]);
    fixture.componentRef.setInput('arrows', true);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const arrows = [...el.querySelectorAll('app-icon')];
    expect(arrows).toHaveLength(1);
    expect(arrows[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(
      [...el.querySelectorAll('[role="listitem"]')].map((item) => item.textContent?.trim()),
    ).toEqual(['To do', 'Done']);
  });
});
