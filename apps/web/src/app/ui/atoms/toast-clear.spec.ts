import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ToastClear, liftToast } from './toast-clear';

@Component({
  imports: [ToastClear],
  template: `@if (shown()) {
    <div appToastClear><span></span></div>
  }`,
})
class Host {
  readonly shown = signal(true);
}

/** Actions in a part of their own beside the field that grows, as app-editor-foot holds them in the composer. */
@Component({
  imports: [ToastClear],
  template: `<section>
    <p></p>
    <div class="foot">
      <div appToastClear><span></span></div>
    </div>
  </section>`,
})
class Composer {}

/** The actions as app-editor-foot draws them: its own template's root. */
@Component({
  selector: 'app-test-foot',
  imports: [ToastClear],
  template: `<div appToastClear><span></span></div>`,
})
class Foot {}

/** The description card: its foot is a root of `@if (editing())`, drawn once the editor opens. */
@Component({
  imports: [Foot],
  template: `<section>
    <p></p>
    @if (editing()) {
      <app-test-foot />
    }
  </section>`,
})
class Card {
  readonly editing = signal(false);
}

/** The shell's toast host, with a toast 200 px wide and `height` tall in the middle of the window, 24 px above its bottom, when `shown`. */
function toastHost() {
  const host = document.createElement('app-toasts');
  document.body.append(host);
  const show = (height = 48) => {
    const toast = document.createElement('div');
    toast.className = 'toast';
    vi.spyOn(toast, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 300,
      top: innerHeight - 24 - height,
      bottom: innerHeight - 24,
      height,
    } as DOMRect);
    host.append(toast);
  };
  return { host, show };
}

/** Puts the actions (the row and its button) at `rect`. */
function at(actions: HTMLElement, rect: Partial<DOMRect>) {
  for (const node of [actions, actions.firstElementChild!])
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(rect as DOMRect);
}

describe('ToastClear', () => {
  const lift = () => document.documentElement.style.getPropertyValue('--toast-lift');
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('app-toasts').forEach((node) => node.remove());
  });

  it('lifts a shown toast above actions it would cover at the window’s bottom, not above actions higher up or beside it, and lets go when they go', async () => {
    const { show } = toastHost();
    show();
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const actions = (fixture.nativeElement as HTMLElement).querySelector('div')!;
    const across = { left: 16, right: 374 };
    at(actions, { ...across, top: innerHeight - 52.5, bottom: innerHeight - 12 });
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('53px');
    at(actions, { ...across, top: 100, bottom: 140 });
    window.dispatchEvent(new Event('resize'));
    expect(lift()).toBe('0px');
    // At the bottom but left of the toast (a wide window): it covers nothing there.
    at(actions, { left: 0, right: 90, top: innerHeight - 52, bottom: innerHeight - 12 });
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('0px');
    fixture.componentInstance.shown.set(false);
    await fixture.whenStable();
    expect(lift()).toBe('');
  });

  it('lifts the toast only when its buttons reach where the toast stands, by the toast’s own height', async () => {
    const { host, show } = toastHost();
    show();
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const actions = (fixture.nativeElement as HTMLElement).querySelector('div')!;
    // In the bottom 96 px, yet above a one-line toast, which starts 72 px up: it covers nothing.
    at(actions, { left: 16, right: 374, top: innerHeight - 120, bottom: innerHeight - 80 });
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('0px');
    // A two-line toast reaches them.
    host.replaceChildren();
    show(72);
    await Promise.resolve();
    expect(lift()).toBe('120px');
    fixture.destroy();
  });

  it('asks nothing while no toast is shown, and lifts the toast that comes', async () => {
    const { show } = toastHost();
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const actions = (fixture.nativeElement as HTMLElement).querySelector('div')!;
    at(actions, { left: 16, right: 374, top: innerHeight - 60, bottom: innerHeight - 20 });
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('0px');
    show();
    await Promise.resolve();
    expect(lift()).toBe('60px');
    fixture.destroy();
  });

  it('measures the toast again when its words change in place (live-guard review 2026-12-12)', async () => {
    const { host } = toastHost();
    const toast = document.createElement('div');
    toast.className = 'toast';
    const words = document.createTextNode('Saved.');
    toast.append(words);
    let height = 48;
    vi.spyOn(toast, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          left: 100,
          right: 300,
          top: innerHeight - 24 - height,
          bottom: innerHeight - 24,
          height,
        }) as DOMRect,
    );
    host.append(toast);
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const actions = (fixture.nativeElement as HTMLElement).querySelector('div')!;
    at(actions, { left: 16, right: 374, top: innerHeight - 120, bottom: innerHeight - 80 });
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('0px');
    // The same toast says more, on two lines: it now reaches the buttons.
    height = 72;
    words.data = 'The comment was not saved. Try again.';
    await Promise.resolve();
    expect(lift()).toBe('120px');
    fixture.destroy();
  });

  it('measures again when the form around a part holding the actions grows (app-editor-foot in the composer)', async () => {
    const watched = new Set<Element>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(box: Element) {
          watched.add(box);
        }
        disconnect() {
          watched.clear();
        }
      },
    );
    try {
      const fixture = TestBed.createComponent(Composer);
      await fixture.whenStable();
      expect(watched).toContain((fixture.nativeElement as HTMLElement).querySelector('section'));
      fixture.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('watches the form around a foot drawn when an editor opens (the description card’s @if)', async () => {
    const watched = new Set<Element>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(box: Element) {
          watched.add(box);
        }
        disconnect() {
          watched.clear();
        }
      },
    );
    try {
      const fixture = TestBed.createComponent(Card);
      await fixture.whenStable();
      fixture.componentInstance.editing.set(true);
      await fixture.whenStable();
      expect(watched).toContain((fixture.nativeElement as HTMLElement).querySelector('section'));
      fixture.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the highest lift asked for while two parts ask', () => {
    const root = document.documentElement;
    const bar = {};
    const form = {};
    liftToast(root, bar, 103);
    liftToast(root, form, 60);
    expect(lift()).toBe('103px');
    liftToast(root, bar, null);
    expect(lift()).toBe('60px');
    liftToast(root, form, null);
    expect(lift()).toBe('');
  });
});
