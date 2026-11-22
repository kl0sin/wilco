import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import type { HistoryEntry } from '@wilco/contracts';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import { ActivitySection } from './activity-section';
import { FLEET } from './testing';

const created: HistoryEntry = {
  requestId: '019aa0c0-0000-7000-8000-000000000600',
  occurredAt: '2026-11-10T09:15:00.000Z',
  actor: { id: '019aa0c0-0000-7000-8000-000000000101', name: 'Anna K.', image: null },
  via: 'web',
  clientName: null,
  changes: [
    { kind: 'created', field: null, oldId: null, newId: null, oldDisplay: null, newDisplay: null },
  ],
};

async function render(hasMore: boolean, entries: HistoryEntry[] = [created]) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }],
  });
  const fixture = TestBed.createComponent(ActivitySection);
  fixture.componentRef.setInput('entries', entries);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  fixture.componentRef.setInput('hasMore', hasMore);
  const more = vi.fn();
  fixture.componentInstance.more.subscribe(more);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const earlier = () =>
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Show earlier changes');
  return { fixture, el, text, more, earlier };
}

describe('ActivitySection', () => {
  it('shows the heading, the lead and the list', async () => {
    const { el, text } = await render(false);
    expect([
      text(el.querySelector('h2')),
      text(el.querySelector('h2 + p')),
      el.querySelector('h2 + p')?.classList.contains('wl-lead'),
      el.querySelectorAll('ol[aria-label="Activity"] li').length,
      el.querySelector('.card'),
      el.querySelector('ol')?.closest('.wl-card') !== null,
    ]).toEqual([
      'Activity',
      'Every change is kept with who made it, when and how. Entries cannot be edited or deleted.',
      false,
      1,
      null,
      true,
    ]);
  });

  it('offers Show earlier changes inside the card only while there are more, without a number', async () => {
    const more = await render(true);
    const button = more.earlier();
    expect([
      !!button?.closest('.box'),
      button?.closest('ol'),
      button?.classList.contains('wl-link'),
      /\d/.test(more.text(button) ?? ''),
    ]).toEqual([true, null, true, false]);
    const done = await render(false);
    expect(done.earlier()).toBeUndefined();
  });

  it('emits more once per press', async () => {
    const { earlier, more } = await render(true);
    earlier()?.click();
    earlier()?.click();
    expect(more.mock.calls.length).toBe(2);
  });

  it('draws no empty card for a history without entries', async () => {
    const { el } = await render(false, []);
    expect([el.querySelector('h2') !== null, el.querySelector('.box')]).toEqual([true, null]);
  });

  it('says politely that earlier changes are loading once the wait lasts, and nothing for a quick answer', async () => {
    const { fixture } = await render(true);
    const said = () => document.getElementById('wl-announcer')?.textContent ?? '';
    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();
    fixture.componentRef.setInput('loading', false);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, BUSY_DELAY_MS + ANNOUNCE_DELAY_MS + 50));
    expect(said()).not.toBe('Loading earlier changes…');
    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, BUSY_DELAY_MS + ANNOUNCE_DELAY_MS + 50));
    expect(said()).toBe('Loading earlier changes…');
  });

  it('finds the row of an entry by its place, for focus', async () => {
    const second = { ...created, requestId: '019aa0c0-0000-7000-8000-000000000601' };
    const { fixture, el } = await render(false, [created, second]);
    const section = fixture.componentInstance;
    expect([section.row(1) === el.querySelectorAll('ol > li')[1], section.row(2)]).toEqual([
      true,
      null,
    ]);
  });
});
