import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from '../atoms/announce';
import { SaveBar } from './save-bar';

@Component({
  imports: [SaveBar],
  template: `
    <app-save-bar
      [dirty]="dirty()"
      [busy]="busy()"
      [saved]="saved()"
      (save)="said.push('save')"
      (discard)="said.push('discard')"
    />
  `,
})
class Host {
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly saved = signal(false);
  readonly said: string[] = [];
}

const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const region = () => el.querySelector<HTMLElement>('[role="region"]');
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent?.trim() === name,
    );
  return { fixture, el, region, button, host: fixture.componentInstance };
}

describe('SaveBar', () => {
  afterEach(() => vi.useRealTimers());

  it('appears when dirty, as a region named "Unsaved changes"', async () => {
    const { fixture, region, host } = await render();
    expect(region()).toBeNull();
    host.dirty.set(true);
    await fixture.whenStable();
    expect(region()?.getAttribute('aria-label')).toBe('Unsaved changes');
    expect(region()?.textContent).toContain('Unsaved changes');
  });

  it('saves and discards', async () => {
    const { fixture, button, host } = await render();
    host.dirty.set(true);
    await fixture.whenStable();
    button('Save')?.click();
    button('Discard')?.click();
    expect(host.said).toEqual(['save', 'discard']);
  });

  it('shows Save busy', async () => {
    const { fixture, button, host } = await render();
    host.dirty.set(true);
    host.busy.set(true);
    await fixture.whenStable();
    const save = button('Save');
    expect([
      save?.getAttribute('aria-busy'),
      button('Discard')?.getAttribute('aria-disabled'),
    ]).toEqual(['true', 'true']);
    save?.click();
    button('Discard')?.click();
    expect(host.said).toEqual([]);
  });

  it('stays after a save with Save aria-disabled, focus kept on Save, and "Saved" said inline, politely', async () => {
    const { fixture, el, region, button, host } = await render();
    host.dirty.set(true);
    await fixture.whenStable();
    const save = button('Save');
    save?.focus();
    host.busy.set(true);
    await fixture.whenStable();
    vi.useFakeTimers();
    host.busy.set(false);
    host.dirty.set(false);
    host.saved.set(true);
    fixture.detectChanges();
    expect(region()).not.toBeNull();
    expect(button('Save')).toBe(save);
    expect([save?.getAttribute('aria-disabled'), document.activeElement === save]).toEqual([
      'true',
      true,
    ]);
    expect(el.textContent).toContain('Saved');
    expect(button('Discard')).toBeUndefined();
    expect(region()?.textContent).not.toContain('Unsaved changes');
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(announced()).toBe('Saved');
    save?.click();
    expect(host.said).toEqual([]);
  });

  it('goes when neither dirty nor saved', async () => {
    const { fixture, region, host } = await render();
    host.saved.set(true);
    await fixture.whenStable();
    expect(region()).not.toBeNull();
    host.saved.set(false);
    await fixture.whenStable();
    expect(region()).toBeNull();
  });

  it('names its region from its state: "Unsaved changes", then "Changes saved"', async () => {
    const { fixture, region, host } = await render();
    host.dirty.set(true);
    await fixture.whenStable();
    expect(region()?.getAttribute('aria-label')).toBe('Unsaved changes');
    host.dirty.set(false);
    host.saved.set(true);
    await fixture.whenStable();
    expect(region()?.getAttribute('aria-label')).toBe('Changes saved');
  });

  it('lifts the toast above itself while it is in sight, by the distance from the window’s bottom to its top', async () => {
    let measure: () => void = () => undefined;
    const observed: Element[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          measure = callback;
        }
        observe(target: Element) {
          observed.push(target);
        }
        disconnect() {
          observed.length = 0;
        }
      },
    );
    const lift = () => document.documentElement.style.getPropertyValue('--toast-lift');
    const { fixture, region, host } = await render();
    expect(lift()).toBe('');
    host.dirty.set(true);
    await fixture.whenStable();
    expect(observed).toEqual([region()]);
    const rect = vi.spyOn(region() as HTMLElement, 'getBoundingClientRect');
    // Sticky at the bottom: 16 px from it, 86 px tall.
    rect.mockReturnValue({ top: innerHeight - 102.4, bottom: innerHeight - 16 } as DOMRect);
    measure();
    expect(lift()).toBe('103px');
    // Scrolled out of sight below the window: nothing to lift over.
    rect.mockReturnValue({ top: innerHeight + 40, bottom: innerHeight + 126 } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('0px');
    host.dirty.set(false);
    await fixture.whenStable();
    expect(lift()).toBe('');
    vi.unstubAllGlobals();
  });
});
