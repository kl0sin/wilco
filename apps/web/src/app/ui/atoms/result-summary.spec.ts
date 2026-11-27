import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from './announce';
import { BUSY_DELAY_MS } from './button';
import { ResultSummary } from './result-summary';
import { fakeClock } from './testing';

@Component({
  imports: [ResultSummary],
  template: `<app-result-summary
    [text]="text()"
    [spoken]="spoken()"
    [busy]="busy()"
    [revision]="revision()"
  />`,
})
class Host {
  readonly revision = signal<unknown>(0);
  readonly text = signal<string | null>('Showing all issues.');
  readonly busy = signal(false);
  readonly spoken = signal<string | null>(null);
}

const announced = () => document.getElementById('wl-announcer')?.textContent ?? null;
/** From a change to its sentence in the live region: it holds for --delay-busy, then the region's own delay. */
const DUE = BUSY_DELAY_MS + ANNOUNCE_DELAY_MS;

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const line = () => el.querySelector('app-result-summary')?.textContent?.trim() ?? '';
  return { fixture, line, elapse: fakeClock(fixture) };
}

describe('ResultSummary', () => {
  afterEach(() => document.getElementById('wl-announcer')?.replaceChildren());

  it('shows the text and announces a change once', async () => {
    const { fixture, line, elapse } = await render();
    expect(line()).toBe('Showing all issues.');
    // The first sentence arrives with the page: nothing is said for it.
    await elapse(DUE);
    expect(announced() ?? '').toBe('');
    fixture.componentInstance.text.set('Showing issues assigned to Anna K.');
    await elapse(DUE - 1);
    expect(announced() ?? '').toBe('');
    await elapse(1);
    expect([line(), announced()]).toEqual([
      'Showing issues assigned to Anna K.',
      'Showing issues assigned to Anna K.',
    ]);
    document.getElementById('wl-announcer')?.replaceChildren();
    await elapse(DUE);
    expect(announced()).toBe('');
  });

  it('says nothing when the text is null', async () => {
    const { fixture, line, elapse } = await render();
    fixture.componentInstance.text.set(null);
    await elapse(DUE);
    expect([line(), announced() ?? '']).toEqual(['', '']);
  });

  it('shows "Updating…" only after --delay-busy and never announces it', async () => {
    const { fixture, line, elapse } = await render();
    fixture.componentInstance.busy.set(true);
    await elapse(BUSY_DELAY_MS - 1);
    expect(line()).toBe('Showing all issues.');
    await elapse(1);
    expect(line()).toBe('Updating…');
    await elapse(DUE);
    expect(announced() ?? '').not.toContain('Updating');
    fixture.componentInstance.busy.set(false);
    await elapse(0);
    expect(line()).toBe('Showing all issues.');
  });

  it('announces the same sentence again after it changed and came back', async () => {
    const { fixture, elapse } = await render();
    fixture.componentInstance.text.set('Showing issues of type Bug.');
    await elapse(DUE);
    fixture.componentInstance.text.set('Showing all issues.');
    await elapse(DUE);
    expect(announced()).toBe('Showing all issues.');
  });

  it('waits until the sentence has held for --delay-busy, so typing is said once, not per key', async () => {
    const { fixture, elapse } = await render();
    for (const query of ['a', 'an', 'ann']) {
      fixture.componentInstance.text.set(`Showing people matching ${query}`);
      await elapse(BUSY_DELAY_MS - 1);
      expect(announced() ?? '').toBe('');
    }
    await elapse(ANNOUNCE_DELAY_MS);
    expect(announced() ?? '').toBe('');
    await elapse(1);
    expect(announced()).toBe('Showing people matching ann');
  });

  it('says the same sentence again for a new revision (another answer with the same words), once', async () => {
    const { fixture, elapse } = await render();
    fixture.componentInstance.text.set('Showing issues matching your filters.');
    fixture.componentInstance.revision.set(1);
    await elapse(DUE);
    expect(announced()).toBe('Showing issues matching your filters.');
    document.getElementById('wl-announcer')?.replaceChildren();
    fixture.componentInstance.revision.set(2);
    await elapse(DUE);
    expect(announced()).toBe('Showing issues matching your filters.');
    document.getElementById('wl-announcer')?.replaceChildren();
    await elapse(DUE);
    expect(announced()).toBe('');
  });

  it('says `spoken` instead of the line when it is given, and the line again when it is not', async () => {
    const { fixture, line, elapse } = await render();
    fixture.componentInstance.text.set('Showing issues labelled legacy-sync.');
    fixture.componentInstance.spoken.set('Nothing matches these filters.');
    await elapse(DUE);
    expect([line(), announced()]).toEqual([
      'Showing issues labelled legacy-sync.',
      'Nothing matches these filters.',
    ]);
    fixture.componentInstance.spoken.set(null);
    await elapse(DUE);
    expect(announced()).toBe('Showing issues labelled legacy-sync.');
  });
});
