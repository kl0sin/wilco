import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { EpicRef } from '@wilco/contracts';
import { declared, fakeClock } from '../ui/atoms/testing';
import { BacklogFilters } from './backlog-filters';
import { OFFLINE } from './testing';

/** The Showing line as the backlog page draws it. */
@Component({
  imports: [BacklogFilters],
  template: `<app-backlog-filters
    [text]="text()"
    [busy]="busy()"
    [revision]="revision()"
    [epic]="epic()"
    [failed]="failed()"
    [clearable]="clearable()"
    (clear)="clears = clears + 1"
    (again)="agains = agains + 1"
  />`,
})
class Host {
  readonly text = signal('Showing issues assigned to you.');
  readonly busy = signal(false);
  readonly revision = signal(1);
  readonly epic = signal<EpicRef | null>(null);
  readonly failed = signal(false);
  readonly clearable = signal(true);
  clears = 0;
  agains = 0;
}

async function render(change: (host: Host) => void = () => undefined) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  change(fixture.componentInstance);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((each) => text(each) === name);
  const link = (name: string) =>
    [...el.querySelectorAll<HTMLAnchorElement>('a')].find((each) => text(each) === name);
  return { fixture, host: fixture.componentInstance, el, text, button, link };
}

describe('BacklogFilters (the backlog’s Showing line)', () => {
  it('offers no Clear filters while the lists shown are not filtered (a first filter on its way), as the board', async () => {
    const { el, text, button } = await render((host) => {
      host.text.set('Showing all issues.');
      host.clearable.set(false);
    });
    expect(text(el.querySelector('p.summary'))).toBe('Showing all issues.');
    expect(button('Clear filters')).toBeUndefined();
  });

  it('says the sentence through the summary, with Clear filters after it, in one paragraph as the board’s line', async () => {
    const { el, text, button, host, fixture } = await render();
    const line = el.querySelector('p.summary');
    expect(line).not.toBeNull();
    expect(text(line?.querySelector('app-result-summary'))).toBe('Showing issues assigned to you.');
    expect(line?.querySelector('app-epic-shown')).toBeNull();
    expect(text(line)).toBe('Showing issues assigned to you. Clear filters');
    expect(button('Show all')).toBeUndefined();
    button('Clear filters')?.click();
    await fixture.whenStable();
    expect(host.clears).toBe(1);
    // No count anywhere in the line.
    expect(text(line)).not.toMatch(/\d/);
  });

  it('draws one epic’s tag with Show all and Open the epic, the sentence still said through the hidden summary', async () => {
    const { el, text, button, link, host, fixture } = await render((host) => {
      host.epic.set(OFFLINE);
      host.text.set(`Showing the issues of ${OFFLINE.title}.`);
    });
    const summary = el.querySelector<HTMLElement>('app-result-summary');
    expect(summary?.style.display).toBe('none');
    expect(text(summary)).toBe(`Showing the issues of ${OFFLINE.title}.`);
    expect(text(el.querySelector('app-epic-shown'))).toMatch(/^Showing the issues of /);
    expect(el.querySelector('app-epic-shown app-epic-tag')).not.toBeNull();
    expect(button('Clear filters')).toBeUndefined();
    expect(link('Open the epic')?.getAttribute('href')).toBe('/issues/FLT-180');
    button('Show all')?.click();
    await fixture.whenStable();
    expect(host.clears).toBe(1);
  });

  it('says a failed update as an alert with Try again, keeping the last answer’s sentence', async () => {
    const { el, text, button, host, fixture } = await render((host) => host.failed.set(true));
    const alert = el.querySelector('[role="alert"]');
    expect(text(alert)).toBe('The backlog could not be updated.');
    // The parts in the board's order: the sentence, the failure, Try again, then Clear filters.
    expect(
      [...(el.querySelector('p.summary')?.children ?? [])]
        .filter((part) => (part as HTMLElement).style.display !== 'none')
        .map((part) => text(part)),
    ).toEqual([
      'Showing issues assigned to you.',
      'The backlog could not be updated.',
      'Try again',
      'Clear filters',
    ]);
    button('Try again')?.click();
    await fixture.whenStable();
    expect(host.agains).toBe(1);
    host.failed.set(false);
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(button('Try again')).toBeUndefined();
  });

  it('says "Updating…" once a change has waited --delay-busy, never at once', async () => {
    const { el, text, host, fixture } = await render();
    const pass = fakeClock(fixture);
    host.busy.set(true);
    await pass(0);
    expect(text(el.querySelector('app-result-summary'))).toBe('Showing issues assigned to you.');
    await pass(400);
    expect(text(el.querySelector('app-result-summary'))).toBe('Updating…');
    host.busy.set(false);
    await pass(0);
    expect(text(el.querySelector('app-result-summary'))).toBe('Showing issues assigned to you.');
  });

  it('copies the board’s .summary rules with their tokens: wrapping, the small type in --text2, the alert in --danger-text', async () => {
    const { el } = await render((host) => host.failed.set(true));
    const line = el.querySelector('p.summary') as Element;
    expect(declared(line, 'display')).toBe('flex');
    expect(declared(line, 'flex-wrap')).toBe('wrap');
    expect(declared(line, 'gap')).toBe('var(--space-4) var(--space-16)');
    expect(declared(line, 'margin')).toBe('0 0 var(--space-16)');
    expect(declared(line, 'font-size')).toBe('var(--fs-small)');
    expect(declared(line, 'color')).toBe('var(--text2)');
    expect(declared(line.querySelector('[role="alert"]') as Element, 'color')).toBe(
      'var(--danger-text)',
    );
  });
});
