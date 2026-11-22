import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from '../atoms/announce';
import { BUSY_DELAY_MS } from '../atoms/button';
import { EntriesFoot } from './entries-foot';

const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Component({
  imports: [EntriesFoot],
  template: `<app-entries-foot
    [busy]="busy()"
    busyLabel="Loading earlier changes…"
    i18n-busyLabel
    (more)="asked = asked + 1"
    i18n
    >Show earlier changes</app-entries-foot
  >`,
})
class Host {
  readonly busy = signal(false);
  asked = 0;
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = () => el.querySelector<HTMLButtonElement>('app-entries-foot button');
  return { fixture, host: fixture.componentInstance, el, button };
}

describe('EntriesFoot', () => {
  afterEach(() => document.getElementById('wl-announcer')?.replaceChildren());

  it('is the card’s foot holding a text button with the words given, which asks for more', async () => {
    const { el, button, host } = await render();
    expect([
      el.querySelector('app-entries-foot')?.classList.contains('wl-entries-foot'),
      button()?.classList.contains('wl-link'),
      button()?.textContent?.trim(),
      button()?.hasAttribute('aria-busy'),
    ]).toEqual([true, true, 'Show earlier changes', false]);
    button()?.click();
    expect(host.asked).toBe(1);
  });

  it('keeps its place and focus while busy: aria-busy and a spinner, no second ask, and its busy words said once the wait lasts', async () => {
    const { fixture, host, button, el } = await render();
    button()?.focus();
    host.busy.set(true);
    await fixture.whenStable();
    button()?.click();
    expect([
      host.asked,
      button()?.getAttribute('aria-busy'),
      !!el.querySelector('.wl-spinner'),
      document.activeElement === button(),
      announced(),
    ]).toEqual([0, 'true', true, true, '']);
    await wait(BUSY_DELAY_MS + ANNOUNCE_DELAY_MS + 20);
    expect(announced()).toBe('Loading earlier changes…');
  });

  it('says nothing when the page arrived before the wait lasted', async () => {
    const { fixture, host } = await render();
    host.busy.set(true);
    await fixture.whenStable();
    host.busy.set(false);
    await fixture.whenStable();
    await wait(BUSY_DELAY_MS + ANNOUNCE_DELAY_MS + 20);
    expect(announced()).toBe('');
  });
});
