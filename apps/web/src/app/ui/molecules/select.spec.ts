import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FIELD_CONTEXT } from '../atoms/field-context';
import { Select, type SelectOption } from './select';

const LABEL_ID = 'wl-field-test-label';

/** Stands in for the form field: the select reads the field's ids from FIELD_CONTEXT, as the input atom does. */
@Component({
  selector: 'app-test-field',
  providers: [
    {
      provide: FIELD_CONTEXT,
      useValue: {
        id: 'wl-field-test',
        labelId: LABEL_ID,
        describedBy: signal('wl-field-test-hint'),
        invalid: signal(false),
        required: signal(true),
      },
    },
  ],
  template: `<span [id]="labelId" i18n>Expires</span><ng-content /><span
      id="wl-field-test-hint"
      i18n
      >The day it stops working.</span
    >`,
})
class TestField {
  protected readonly labelId = LABEL_ID;
}

@Component({
  imports: [Select, TestField],
  template: `
    <app-test-field>
      <app-select [options]="days" [(value)]="expiry" />
    </app-test-field>
    <app-select
      [options]="roles"
      [(value)]="role"
      [disabled]="true"
      [disabledReason]="text.lastAdmin"
    />
  `,
})
class Host {
  readonly expiry = signal(90);
  readonly role = signal('Owner');
  protected readonly text = { lastAdmin: 'The last Owner keeps the role.' };
  protected readonly days: readonly SelectOption<number>[] = [
    { value: 7, label: 'In 7 days' },
    { value: 30, label: 'In 30 days' },
    { value: 90, label: 'In 90 days' },
    { value: 365, label: 'In 365 days' },
  ];
  protected readonly roles: readonly SelectOption<string>[] = [{ value: 'Owner', label: 'Owner' }];
}

const listbox = () => document.querySelector<HTMLElement>('[role="listbox"]');
const options = () => [...(listbox()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
const nameOf = (node: Element | null | undefined) =>
  (node?.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent?.trim())
    .join(' ');

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [trigger, disabled] = [...el.querySelectorAll<HTMLButtonElement>('app-select button')];
  const settle = () => fixture.whenStable();
  const press = async (target: Element | null | undefined, key: string, keyCode: number) => {
    target?.dispatchEvent(
      new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }),
    );
    await settle();
  };
  return { fixture, el, trigger, disabled, settle, press };
}

describe('Select', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('names its trigger from the field and its value, and says it opens a listbox', async () => {
    const { trigger } = await render();
    expect(nameOf(trigger)).toBe('Expires In 90 days');
    expect([
      trigger?.getAttribute('aria-haspopup'),
      trigger?.getAttribute('aria-expanded'),
      trigger?.getAttribute('aria-describedby'),
      trigger?.id,
    ]).toEqual(['listbox', 'false', 'wl-field-test-hint', 'wl-field-test']);
    expect(listbox()).toBeNull();
  });

  it('opens with Enter, Space and Arrow Down, on the chosen option', async () => {
    const { trigger, press } = await render();
    for (const [key, code] of [
      ['Enter', 13],
      [' ', 32],
      ['ArrowDown', 40],
    ] as const) {
      trigger?.focus();
      await press(trigger, key, code);
      expect(trigger?.getAttribute('aria-expanded'), key).toBe('true');
      expect(options().map((option) => option.getAttribute('aria-selected'))).toEqual([
        'false',
        'false',
        'true',
        'false',
      ]);
      expect(document.activeElement).toBe(options()[2]);
      await press(document.activeElement, 'Escape', 27);
    }
  });

  it('moves by arrows and type-ahead, chooses with Enter, closes and returns focus to the trigger', async () => {
    const { fixture, trigger, press } = await render();
    trigger?.focus();
    await press(trigger, 'Enter', 13);
    await press(document.activeElement, 'ArrowDown', 40);
    expect(document.activeElement?.textContent).toContain('In 365 days');
    await press(document.activeElement, 'ArrowDown', 40);
    // Wraps from the last to the first.
    expect(document.activeElement?.textContent).toContain('In 7 days');
    await press(document.activeElement, 'Enter', 13);
    expect(fixture.componentInstance.expiry()).toBe(7);
    expect([listbox(), document.activeElement]).toEqual([null, trigger]);
    expect(trigger?.textContent).toContain('In 7 days');
    expect(nameOf(trigger)).toBe('Expires In 7 days');
  });

  it('chooses with a click; a second click on the trigger or one outside closes it without a change', async () => {
    const { fixture, trigger, settle } = await render();
    trigger?.click();
    await settle();
    options()[1]?.click();
    await settle();
    expect([fixture.componentInstance.expiry(), listbox()]).toEqual([30, null]);
    trigger?.click();
    await settle();
    trigger?.click();
    await settle();
    expect([listbox(), trigger?.getAttribute('aria-expanded')]).toEqual([null, 'false']);
    trigger?.click();
    await settle();
    document.body.click();
    await settle();
    expect([fixture.componentInstance.expiry(), listbox()]).toEqual([30, null]);
  });

  it('closes with Escape without changing the value, and focus goes back to the trigger', async () => {
    const { fixture, trigger, press } = await render();
    trigger?.focus();
    await press(trigger, 'ArrowDown', 40);
    await press(document.activeElement, 'ArrowUp', 38);
    await press(document.activeElement, 'Escape', 27);
    expect([fixture.componentInstance.expiry(), listbox(), document.activeElement]).toEqual([
      90,
      null,
      trigger,
    ]);
  });

  it('closes on Tab without a change and leaves the Tab to go on from the trigger, so the form keeps its order', async () => {
    const { fixture, trigger, press, settle } = await render();
    trigger?.focus();
    await press(trigger, 'ArrowDown', 40);
    await press(document.activeElement, 'ArrowDown', 40);
    for (const shiftKey of [false, true]) {
      if (!listbox()) {
        trigger?.focus();
        await press(trigger, 'ArrowDown', 40);
      }
      const tab = new KeyboardEvent('keydown', {
        key: 'Tab',
        keyCode: 9,
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      document.activeElement?.dispatchEvent(tab);
      await settle();
      // Focus is on the trigger when the browser moves it on: the next or the previous stop of the form.
      expect([listbox(), document.activeElement, tab.defaultPrevented]).toEqual([
        null,
        trigger,
        false,
      ]);
    }
    expect(fixture.componentInstance.expiry()).toBe(90);
  });

  it('explains a disabled select through aria-describedby and does not open', async () => {
    const { disabled, press } = await render();
    const reason = document.getElementById(disabled?.getAttribute('aria-describedby') ?? '');
    expect([disabled?.getAttribute('aria-disabled'), reason?.textContent?.trim()]).toEqual([
      'true',
      'The last Owner keeps the role.',
    ]);
    disabled?.click();
    await press(disabled, 'Enter', 13);
    expect(listbox()).toBeNull();
    // Still in the tab order, so the reason is heard.
    expect(disabled?.disabled).toBe(false);
  });
});
