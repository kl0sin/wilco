import { TestBed } from '@angular/core/testing';
import type { Status } from '@wilco/contracts';
import { MovePanel } from './move-panel';
import { status } from './testing';

async function render(target: Status) {
  const fixture = TestBed.createComponent(MovePanel);
  fixture.componentRef.setInput('status', target);
  const confirmed = vi.fn();
  const cancelled = vi.fn();
  fixture.componentInstance.confirmed.subscribe(confirmed);
  fixture.componentInstance.cancelled.subscribe(cancelled);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (name: string) => {
    [...el.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === name)
      ?.click();
    await fixture.whenStable();
  };
  const note = el.querySelector('textarea') as HTMLTextAreaElement;
  return {
    fixture,
    el,
    confirmed,
    cancelled,
    press,
    note,
    radios: () => [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')],
  };
}

describe('MovePanel', () => {
  it('asks for a resolution only when the status has one', async () => {
    expect((await render(status('In progress'))).radios()).toEqual([]);
    const closed = await render(status('Closed'));
    expect(closed.radios().map((radio) => radio.value)).toEqual([
      'Duplicate',
      "Won't do",
      'No repro',
    ]);
    expect(document.activeElement).toBe(closed.radios()[0]);
  });
  it('sends the move with the resolution and the note', async () => {
    const { el, confirmed, press, note, radios } = await render(status('Closed'));
    await press('Move');
    expect([confirmed.mock.calls.length, el.textContent]).toEqual([
      0,
      expect.stringContaining('Choose a resolution.'),
    ]);
    radios()[0]?.click();
    note.value = '  Same as FLT-450. ';
    note.dispatchEvent(new Event('input'));
    await press('Move');
    expect(confirmed).toHaveBeenCalledWith({ resolution: 'Duplicate', note: 'Same as FLT-450.' });
    const plain = await render(status('In progress'));
    await plain.press('Move');
    expect(plain.confirmed).toHaveBeenCalledWith({});
  });
  it('cancels without sending anything', async () => {
    const { fixture, confirmed, cancelled, press, note } = await render(status('Done'));
    await press('Cancel');
    note.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect([cancelled.mock.calls.length, confirmed.mock.calls.length]).toEqual([2, 0]);
  });
});
