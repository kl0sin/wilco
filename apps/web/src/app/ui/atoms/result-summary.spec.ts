import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ResultSummary } from './result-summary';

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
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const line = () => el.querySelector('app-result-summary')?.textContent?.trim() ?? '';
  return { fixture, line, settle: () => fixture.whenStable() };
}

describe('ResultSummary', () => {
  afterEach(() => document.getElementById('wl-announcer')?.replaceChildren());

  it('shows the text and announces a change once', async () => {
    const { fixture, line, settle } = await render();
    expect(line()).toBe('Showing all issues.');
    // The first sentence arrives with the page: nothing is said for it.
    await wait(450);
    expect(announced() ?? '').toBe('');
    fixture.componentInstance.text.set('Showing issues assigned to Anna K.');
    await settle();
    await wait(450);
    expect([line(), announced()]).toEqual([
      'Showing issues assigned to Anna K.',
      'Showing issues assigned to Anna K.',
    ]);
    document.getElementById('wl-announcer')?.replaceChildren();
    await settle();
    await wait(450);
    expect(announced()).toBe('');
  });

  it('says nothing when the text is null', async () => {
    const { fixture, line, settle } = await render();
    fixture.componentInstance.text.set(null);
    await settle();
    await wait(450);
    expect([line(), announced() ?? '']).toEqual(['', '']);
  });

  it('shows "Updating…" only after --delay-busy and never announces it', async () => {
    const { fixture, line, settle } = await render();
    fixture.componentInstance.busy.set(true);
    await settle();
    expect(line()).toBe('Showing all issues.');
    await wait(350);
    await settle();
    expect(line()).toBe('Updating…');
    expect(announced() ?? '').not.toContain('Updating');
    fixture.componentInstance.busy.set(false);
    await settle();
    expect(line()).toBe('Showing all issues.');
  });

  it('announces the same sentence again after it changed and came back', async () => {
    const { fixture, settle } = await render();
    fixture.componentInstance.text.set('Showing issues of type Bug.');
    await settle();
    await wait(450);
    fixture.componentInstance.text.set('Showing all issues.');
    await settle();
    await wait(450);
    expect(announced()).toBe('Showing all issues.');
  });

  it('waits until the sentence has held for --delay-busy, so typing is said once, not per key', async () => {
    const { fixture, settle } = await render();
    for (const query of ['a', 'an', 'ann']) {
      fixture.componentInstance.text.set(`Showing people matching ${query}`);
      await settle();
      await wait(150);
      expect(announced() ?? '').toBe('');
    }
    await wait(300);
    expect(announced()).toBe('Showing people matching ann');
  });

  it('says the same sentence again for a new revision (another answer with the same words), once', async () => {
    const { fixture, settle } = await render();
    fixture.componentInstance.text.set('Showing issues matching your filters.');
    fixture.componentInstance.revision.set(1);
    await settle();
    await wait(450);
    expect(announced()).toBe('Showing issues matching your filters.');
    document.getElementById('wl-announcer')?.replaceChildren();
    fixture.componentInstance.revision.set(2);
    await settle();
    await wait(450);
    expect(announced()).toBe('Showing issues matching your filters.');
    document.getElementById('wl-announcer')?.replaceChildren();
    await settle();
    await wait(450);
    expect(announced()).toBe('');
  });

  it('says `spoken` instead of the line when it is given, and the line again when it is not', async () => {
    const { fixture, line, settle } = await render();
    fixture.componentInstance.text.set('Showing issues labelled legacy-sync.');
    fixture.componentInstance.spoken.set('Nothing matches these filters.');
    await settle();
    await wait(450);
    expect([line(), announced()]).toEqual([
      'Showing issues labelled legacy-sync.',
      'Nothing matches these filters.',
    ]);
    fixture.componentInstance.spoken.set(null);
    await settle();
    await wait(450);
    expect(announced()).toBe('Showing issues labelled legacy-sync.');
  });
});
