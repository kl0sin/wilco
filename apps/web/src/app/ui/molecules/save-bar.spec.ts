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
      [savedWords]="savedWords()"
      (save)="said.push('save')"
      (discard)="said.push('discard')"
    />
  `,
})
class Host {
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly saved = signal(false);
  readonly savedWords = signal<string | null>(null);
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

  it('with savedWords, says them in the label’s place after a save and gives them the focus, with no "Saved" beside Save', async () => {
    const { fixture, el, region, button, host } = await render();
    host.savedWords.set('Saved. From now on, code that names a Dispatch issue shows on it.');
    host.dirty.set(true);
    await fixture.whenStable();
    // While there is something to save, the words wait.
    expect(region()?.textContent).not.toContain('From now on');
    button('Save')?.focus();
    host.dirty.set(false);
    host.saved.set(true);
    await fixture.whenStable();
    const words = [...el.querySelectorAll<HTMLElement>('[tabindex="-1"]')].find((node) =>
      node.textContent?.includes('From now on'),
    );
    expect(region()?.getAttribute('aria-label')).toBe('Changes saved');
    expect(words?.textContent?.trim()).toBe(
      'Saved. From now on, code that names a Dispatch issue shows on it.',
    );
    expect(document.activeElement).toBe(words);
    expect(button('Save')?.getAttribute('aria-disabled')).toBe('true');
    expect(el.querySelector('.saved')).toBeNull();
    // The next tick brings the bar back as it always is.
    host.saved.set(false);
    host.dirty.set(true);
    await fixture.whenStable();
    expect(region()?.textContent).toContain('Unsaved changes');
    expect(region()?.textContent).not.toContain('From now on');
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
  it('publishes the room it covers only while it is stuck at the bottom, so focus scrolling stops above it', async () => {
    const measures: (() => void)[] = [];
    const watched: Element[] = [];
    class Observer {
      constructor(callback: () => void) {
        measures.push(callback);
      }
      observe(target: Element) {
        watched.push(target);
      }
      disconnect() {
        watched.length = 0;
      }
    }
    vi.stubGlobal('ResizeObserver', Observer);
    vi.stubGlobal('IntersectionObserver', Observer);
    const cover = () => document.documentElement.style.getPropertyValue('--save-bar-cover');
    const measure = () => measures.forEach((each) => each());
    const { fixture, el, host } = await render();
    const part = el.querySelector<HTMLElement>('app-save-bar') as HTMLElement;
    // The sticky offset, as the part's own style sets it in the app.
    part.style.bottom = '16px';
    // The box just ticked, focused, that the bar enters over.
    const ticked = document.body.appendChild(document.createElement('input'));
    ticked.focus();
    const brought = vi.fn();
    ticked.scrollIntoView = brought;
    host.dirty.set(true);
    await fixture.whenStable();
    // Watched where it stands, not only for its size: a group opening above it can push it to the window's bottom.
    expect(watched).toContain(part);
    const rect = vi.spyOn(part, 'getBoundingClientRect');
    // Stuck at the bottom: held 16 px above it, 86 px tall; it asks for its gap again above its top.
    rect.mockReturnValue({ top: innerHeight - 102.4, bottom: innerHeight - 16 } as DOMRect);
    measure();
    expect(cover()).toBe('119px');
    // Entering stuck, it brings the focused control up above itself, once.
    expect(brought).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', behavior: 'smooth' });
    // Resting in the page at the end of its form, in sight: it covers nothing the browser should scroll from.
    rect.mockReturnValue({ top: 200, bottom: 286 } as DOMRect);
    measure();
    expect(cover()).toBe('');
    // Out of sight below the window.
    rect.mockReturnValue({ top: innerHeight + 40, bottom: innerHeight + 126 } as DOMRect);
    measure();
    expect(cover()).toBe('');
    rect.mockReturnValue({ top: innerHeight - 102.4, bottom: innerHeight - 16 } as DOMRect);
    measure();
    expect(cover()).toBe('119px');
    host.dirty.set(false);
    await fixture.whenStable();
    expect(cover()).toBe('');
    expect(brought).toHaveBeenCalledOnce();
    ticked.remove();
    vi.unstubAllGlobals();
  });
});
