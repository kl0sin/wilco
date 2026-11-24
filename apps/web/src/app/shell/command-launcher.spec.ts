import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ToastService } from '../toasts/toast.service';
import { ON_MAC } from '../ui/atoms/shortcut';
import { commandMenu, menuChunk, menuKey, openCommandMenu } from './command-launcher';

/** Mod+K as this platform types it, with whatever else the case adds. */
function chord(init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', {
    key: 'k',
    bubbles: true,
    cancelable: true,
    ...(ON_MAC ? { metaKey: true } : { ctrlKey: true }),
    ...init,
  });
}

const closed = { open: false, waiting: false };

describe('menuKey', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container, input').forEach((node) => node.remove());
  });

  it('opens on Mod+K, also from a text field, and on the platform’s own modifier only', () => {
    const field = document.body.appendChild(document.createElement('input'));
    const event = chord();
    field.dispatchEvent(event);
    expect(menuKey(event, closed, document)).toBe('open');
    expect(menuKey(chord({ key: 'K' }), closed, document)).toBe('open');
    // The other platform's modifier: Ctrl+K on a Mac is a field's kill-line, ⌘ elsewhere is the system's.
    const other = new KeyboardEvent('keydown', {
      key: 'k',
      ...(ON_MAC ? { ctrlKey: true } : { metaKey: true }),
    });
    expect(menuKey(other, closed, document)).toBeNull();
    expect(menuKey(chord({ metaKey: true, ctrlKey: true }), closed, document)).toBeNull();
    expect(menuKey(new KeyboardEvent('keydown', { key: 'k' }), closed, document)).toBeNull();
    expect(menuKey(chord({ key: 'j' }), closed, document)).toBeNull();
  });

  it('does nothing with Alt or Shift, on a repeat, while composing, or when the key was handled already', () => {
    expect(menuKey(chord({ altKey: true }), closed, document)).toBeNull();
    expect(menuKey(chord({ shiftKey: true }), closed, document)).toBeNull();
    expect(menuKey(chord({ repeat: true }), closed, document)).toBeNull();
    expect(menuKey(chord({ isComposing: true }), closed, document)).toBeNull();
    const handled = chord();
    handled.preventDefault();
    expect(menuKey(handled, closed, document)).toBeNull();
  });

  it('does nothing while another overlay has content, and opens again once its pane is empty', () => {
    const container = document.body.appendChild(document.createElement('div'));
    container.className = 'cdk-overlay-container';
    const pane = container.appendChild(document.createElement('div'));
    pane.className = 'cdk-overlay-pane';
    pane.appendChild(document.createElement('div'));
    expect(menuKey(chord(), closed, document)).toBeNull();
    // A popover was opened and closed: its empty pane stays in the container.
    pane.replaceChildren();
    expect(menuKey(chord(), closed, document)).toBe('open');
  });

  it('closes the open menu, whatever the overlay test says, and is ignored while the menu waits', () => {
    const container = document.body.appendChild(document.createElement('div'));
    container.className = 'cdk-overlay-container';
    container.innerHTML = '<div class="cdk-overlay-pane"><div></div></div>';
    expect(menuKey(chord(), { open: true, waiting: false }, document)).toBe('close');
    expect(menuKey(chord(), { open: true, waiting: true }, document)).toBeNull();
    // A held chord never toggles it back and forth.
    expect(menuKey(chord({ repeat: true }), { open: true, waiting: false }, document)).toBeNull();
  });
});

describe('openCommandMenu', () => {
  const original = menuChunk.load;
  afterEach(() => {
    menuChunk.load = original;
  });

  it('loads the menu once, keeps its handle while it is open, and forgets it when it closes', async () => {
    let close = () => undefined as void;
    const open = vi.fn(() => {
      const closedPromise = new Promise<void>((resolve) => (close = resolve));
      return { close: () => close(), closed: closedPromise, waiting: () => false };
    });
    menuChunk.load = () =>
      Promise.resolve({ open } as unknown as Awaited<ReturnType<typeof original>>);
    const injector = TestBed.inject(Injector);
    const first = openCommandMenu(injector, null);
    // While the chunk loads the menu counts as open and waiting, so a second chord does nothing.
    expect(commandMenu()).toEqual({ open: true, waiting: true });
    await Promise.all([first, openCommandMenu(injector, null)]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(commandMenu()).toEqual({ open: true, waiting: false });
    close();
    await Promise.resolve();
    expect(commandMenu()).toEqual(closed);
  });

  it('says so in a toast when the menu cannot be loaded, and can be tried again', async () => {
    const show = vi.spyOn(TestBed.inject(ToastService), 'show');
    menuChunk.load = () => Promise.reject(new Error('offline'));
    await openCommandMenu(TestBed.inject(Injector), null);
    expect(show).toHaveBeenCalledWith('Search could not be loaded. Reload the page and try again.');
    expect(commandMenu()).toEqual(closed);
  });
});
