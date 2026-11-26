import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CdkConnectedOverlay } from '@angular/cdk/overlay';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import type { Blocker } from '@wilco/contracts';
import { MENU_POSITIONS, MENU_POSITIONS_START } from '../ui/atoms/menu';
import { BlockedChip, blockedSentence } from './blocked-chip';
import { PEOPLE, status } from './testing';

const BLOCKERS: Blocker[] = [
  {
    key: 'DSP-212',
    title: 'Keep the active route when the app goes to the background',
    status: status('In progress'),
    assignee: PEOPLE.anna,
  },
  {
    key: 'DPF-41',
    title: 'Update the depot tablets to the new OS build',
    status: status('To do'),
    assignee: null,
  },
  {
    key: 'DPF-44',
    title: 'Label the loading bays',
    status: status('Code review'),
    assignee: PEOPLE.tom,
  },
];

@Component({
  imports: [BlockedChip],
  template: `<app-blocked-chip [blockers]="blockers()" />`,
})
class Host {
  readonly blockers = signal<readonly Blocker[]>(BLOCKERS.slice(0, 1));
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

async function render(blockers: readonly Blocker[] = BLOCKERS.slice(0, 1)) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.blockers.set(blockers);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const host = el.querySelector('app-blocked-chip') as HTMLElement;
  const button = host.querySelector('button') as HTMLButtonElement;
  const pop = () => document.querySelector<HTMLElement>('.wl-blocked-pop');
  return { fixture, host, button, pop };
}

describe('blockedSentence', () => {
  it('says each open blocker with its title and status, semicolons between (links design, "Out of the Tab order")', () => {
    expect(blockedSentence(BLOCKERS.slice(0, 1))).toBe(
      'Blocked by DSP-212, Keep the active route when the app goes to the background, In progress.',
    );
    expect(blockedSentence(BLOCKERS.slice(0, 2))).toBe(
      'Blocked by DSP-212, Keep the active route when the app goes to the background, In progress; DPF-41, Update the depot tablets to the new OS build, To do.',
    );
  });
});

describe('BlockedChip', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('says "Blocked by" and the first blocker’s key in the danger tone, with its glyph', async () => {
    const { host } = await render();
    const chip = host.querySelector('app-chip') as HTMLElement;
    expect(chip.getAttribute('data-tone')).toBe('danger');
    expect(words(chip)).toBe('Blocked by DSP-212');
    expect(words(chip.querySelector('.key'))).toBe('DSP-212');
    expect(chip.querySelector('svg path')?.getAttribute('d')).toBe(
      'M2 8h7.2M6.6 5.2 9.4 8l-2.8 2.8M12.8 3v10',
    );
    expect(chip.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('names one key and "+N" for the others, never a total', async () => {
    const { host } = await render(BLOCKERS);
    expect(words(host.querySelector('app-chip'))).toBe('Blocked by DSP-212 +2');
  });

  it('is hidden from screen readers and out of the tab order; a press never takes focus, and one that travels is the card’s drag', async () => {
    const { host, button } = await render();
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(button.tabIndex).toBe(-1);
    expect(button.hasAttribute('data-lifts')).toBe(true);
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    button.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });

  it('opens the open blockers on a click: the heading, each a link to its issue with its status, key, title, status and assignee, then the note', async () => {
    const { fixture, button, pop } = await render(BLOCKERS.slice(0, 2));
    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const panel = pop()!;
    expect(panel.classList.contains('wl-menu-panel')).toBe(true);
    expect(panel.getAttribute('aria-hidden')).toBe('true');
    expect(words(panel.querySelector('.head'))).toBe('Blocked by');
    const links = [...panel.querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/issues/DSP-212',
      '/issues/DPF-41',
    ]);
    expect(links.every((link) => link.tabIndex === -1)).toBe(true);
    expect(links.map((link) => words(link.querySelector('.name')))).toEqual([
      'DSP-212 Keep the active route when the app goes to the background',
      'DPF-41 Update the depot tablets to the new OS build',
    ]);
    expect(links.map((link) => words(link.querySelector('small')))).toEqual([
      'In progress, Anna K.',
      'To do, Unassigned',
    ]);
    expect(links.map((link) => link.querySelector('app-status-glyph') !== null)).toEqual([
      true,
      true,
    ]);
    expect(words(panel.querySelector('p:last-child'))).toBe(
      'A blocker stops showing here once it is done.',
    );
  });

  it('opens under the chip from its start, then its end, pushed into the window', async () => {
    const { fixture } = await render();
    const overlay = fixture.debugElement
      .queryAllNodes(By.directive(CdkConnectedOverlay))[0]!
      .injector.get(CdkConnectedOverlay);
    expect([overlay.positions, overlay.push]).toEqual([
      [...MENU_POSITIONS_START, ...MENU_POSITIONS],
      true,
    ]);
  });

  it('opens a blocker’s issue from its link and closes', async () => {
    const { fixture, button, pop } = await render();
    const router = TestBed.inject(Router);
    const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    button.click();
    await fixture.whenStable();
    pop()!.querySelector('a')!.click();
    await fixture.whenStable();
    expect(String(go.mock.calls[0]?.[0])).toBe('/issues/DSP-212');
    expect(pop()).toBeNull();
  });

  it('closes on Escape, on a press outside and on a second press of the chip', async () => {
    const { fixture, button, pop } = await render();
    button.click();
    await fixture.whenStable();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(pop()).toBeNull();
    button.click();
    await fixture.whenStable();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await fixture.whenStable();
    expect(pop()).toBeNull();
    button.click();
    await fixture.whenStable();
    button.click();
    await fixture.whenStable();
    expect(pop()).toBeNull();
  });
});
