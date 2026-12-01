import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ForYouItem } from '@wilco/contracts';
import { fyAct, fyItem, FY_ANNA, FY_PIOTR } from '../for-you/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { NOW } from '../ui/format/now';
import { FootLine } from './foot-line';

/** Monday 30 November 2026, 09:40 in the browser's zone (For you plan, call 7). */
const CLOCK = new Date(2026, 10, 30, 9, 40);
const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 10, day, hour, minute).toISOString();

@Component({
  imports: [FootLine],
  template: `<app-foot-line [item]="item()" [faceSize]="size()" />`,
})
class Host {
  readonly item = signal<ForYouItem>(fyItem('DSP-221', 'Route sheet', []));
  readonly size = signal<16 | 22 | 0>(16);
}

async function render(item: ForYouItem, size: 16 | 22 | 0 = 16) {
  TestBed.configureTestingModule({
    providers: [
      { provide: NOW, useValue: () => CLOCK },
      // Anna K., whose own token acted (FY_ANNA is her).
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.item.set(item);
  fixture.componentInstance.size.set(size);
  await fixture.whenStable();
  const el = fixture.nativeElement.querySelector('app-foot-line') as HTMLElement;
  return { el, words: el.textContent?.replace(/\s+/g, ' ').trim() };
}

describe('FootLine (For you plan, task 5.2)', () => {
  it('draws the words of every view, the phrase strong, with the actor’s face first', async () => {
    const { el, words } = await render(
      fyItem('DSP-221', 'Route sheet', [fyAct('mentioned', FY_PIOTR, at(30, 8, 52))]),
    );
    expect(words).toBe('Mentioned you · Piotr · 08:52');
    expect(el.querySelector('b')?.textContent).toBe('Mentioned you');
    expect(el.firstElementChild?.tagName.toLowerCase()).toBe('app-face');
    expect(el.querySelector('a, button')).toBeNull();
  });

  it('says the person’s own token as You … over MCP, and draws no face where the view has none', async () => {
    const { el, words } = await render(
      fyItem('DSP-266', 'Rename the export button', [
        fyAct('moved', FY_ANNA, at(30, 7, 30), { viaMcp: true, status: 'Review' }),
        fyAct('commented', FY_ANNA, at(30, 7, 30), { viaMcp: true }),
      ]),
      0,
    );
    expect(words).toBe('You moved it to Review and commented, over MCP · 07:30');
    expect(el.querySelector('app-face')).toBeNull();
  });

  it('says a mention still waiting once opened as waiting since, by its author', async () => {
    const { words } = await render(
      fyItem('DSP-221', 'Route sheet', [fyAct('mentioned', FY_PIOTR, at(30, 8, 52))], {
        opened: true,
        waits: {
          since: at(30, 8, 52),
          by: FY_PIOTR,
          commentId: '019aa0c0-0000-7000-8000-0000000000c1',
        },
      }),
    );
    expect(words).toBe('Waiting on your answer since 08:52 · Piotr');
  });
});
