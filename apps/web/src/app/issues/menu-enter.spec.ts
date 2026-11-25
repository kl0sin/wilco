import {
  DestroyRef,
  EnvironmentInjector,
  createEnvironmentInjector,
  inject,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { holdMenuEnter } from './menu-enter';

/** A bare dialog host with a form, a field whose own Enter handler submits, and the native submit counted. */
function setup() {
  const host = document.body.appendChild(document.createElement('div'));
  const form = host.appendChild(document.createElement('form'));
  const field = form.appendChild(document.createElement('input'));
  const sent: string[] = [];
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.defaultPrevented) sent.push('field');
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    sent.push('submit');
  });
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  holdMenuEnter(
    host,
    runInInjectionContext(injector, () => inject(DestroyRef)),
  );
  const press = (init: KeyboardEventInit, target: Element = field) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    // jsdom submits no form on Enter: the browser's implicit submission is played here when nothing prevented it.
    if (event.key === 'Enter' && !event.defaultPrevented && !event.ctrlKey && !event.metaKey)
      form.requestSubmit();
    return event;
  };
  return { host, field, sent, press, injector };
}

describe('holdMenuEnter', () => {
  afterEach(() => document.body.replaceChildren());

  it('swallows a plain Enter, repeated or not, so neither the field nor the form sees it', () => {
    const { sent, press } = setup();
    const events = [
      press({ key: 'Enter' }),
      press({ key: 'Enter' }),
      press({ key: 'Enter', repeat: true }),
    ];
    expect([sent, events.map((event) => event.defaultPrevented)]).toEqual([[], [true, true, true]]);
  });

  it('passes Mod+Enter at once, untouched', () => {
    const { sent, press } = setup();
    const ctrl = press({ key: 'Enter', ctrlKey: true });
    const meta = press({ key: 'Enter', metaKey: true });
    expect([sent, ctrl.defaultPrevented, meta.defaultPrevented]).toEqual([
      ['field', 'field'],
      false,
      false,
    ]);
  });

  it('swallows a repeated Mod+Enter, the menu’s Enter still held', () => {
    const { sent, press } = setup();
    const events = [
      press({ key: 'Enter', metaKey: true, repeat: true }),
      press({ key: 'Enter', ctrlKey: true, repeat: true }),
    ];
    expect([sent, events.map((event) => event.defaultPrevented)]).toEqual([[], [true, true]]);
  });

  it('arms on any other key, then lets Enter through as before', () => {
    const { sent, press } = setup();
    press({ key: 'Enter' });
    press({ key: 'a' });
    press({ key: 'Enter' });
    press({ key: 'Enter', repeat: true });
    expect(sent).toEqual(['field', 'submit', 'field', 'submit']);
  });

  it('arms on a pointer press inside the host, not outside it', () => {
    const { host, sent, press } = setup();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    press({ key: 'Enter' });
    expect(sent).toEqual([]);
    host.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    press({ key: 'Enter' });
    expect(sent).toEqual(['field', 'submit']);
  });

  it('holds nothing once its owner is destroyed', () => {
    const { sent, press, injector } = setup();
    injector.destroy();
    press({ key: 'Enter' });
    expect(sent).toEqual(['field', 'submit']);
  });
});
