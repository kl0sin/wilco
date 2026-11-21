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

/** The people picker of the members screen: a searchable select that starts with no value; and the role select of a row, named without a form field. */
@Component({
  imports: [Select],
  template: `
    <app-select
      [options]="people"
      [(value)]="person"
      [searchable]="true"
      [searchLabel]="text.find"
      [label]="text.person"
      [placeholder]="text.choose"
    />
    <app-select [options]="roles" [(value)]="role" [label]="text.roleOf" [busy]="busy()" />
  `,
})
class Picker {
  readonly person = signal<string | null>(null);
  readonly role = signal('Member');
  readonly busy = signal(false);
  protected readonly text = {
    find: 'Find a person',
    person: 'Person',
    choose: 'Choose a person',
    roleOf: 'Role of Piotr',
  };
  protected readonly people: readonly SelectOption<string | null>[] = [
    { value: 'j', label: 'Jan S.', person: { id: 'j', name: 'Jan S.', image: null } },
    {
      value: 'jt',
      label: 'Jan S. – test account for the maintenance crew',
      person: { id: 'jt', name: 'Jan S. – test account for the maintenance crew', image: null },
    },
    { value: 'p', label: 'Piotr' },
    { value: 't', label: 'Tom R.' },
  ];
  protected readonly roles: readonly SelectOption<string>[] = [
    { value: 'Owner', label: 'Owner' },
    { value: 'Admin', label: 'Admin' },
    { value: 'Member', label: 'Member' },
  ];
}

/** A searchable select with nothing to offer, one with its own empty words, and one without `searchLabel`. */
@Component({
  imports: [Select],
  template: `
    <app-select [options]="[]" [(value)]="person" [searchable]="true" [label]="text.person" />
    <app-select
      [options]="[]"
      [(value)]="person"
      [searchable]="true"
      [label]="text.person"
      [emptyLabel]="text.everyone"
    />
  `,
})
class Empty {
  readonly person = signal<string | null>(null);
  protected readonly text = { person: 'Person to add', everyone: 'Everyone is already a member.' };
}

const listbox = () => document.querySelector<HTMLElement>('[role="listbox"]');
const options = () => [...(listbox()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
const nameOf = (node: Element | null | undefined) =>
  (node?.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent?.trim())
    .join(' ');

const field = () => document.querySelector<HTMLInputElement>('.cdk-overlay-container input');
const type = (input: HTMLInputElement | null, text: string) => {
  if (!input) return;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

async function render<T = Host>(host?: new () => T) {
  const fixture = TestBed.createComponent<T>(host ?? (Host as new () => T));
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

  it('keeps a disabled select focusable and explains it', async () => {
    const { disabled, press } = await render();
    disabled?.focus();
    expect(document.activeElement).toBe(disabled);
    await press(disabled, ' ', 32);
    await press(disabled, 'ArrowDown', 40);
    expect([listbox(), disabled?.hasAttribute('disabled')]).toEqual([null, false]);
  });

  it('has no search field unless searchable', async () => {
    const { trigger, settle } = await render();
    trigger?.click();
    await settle();
    expect(listbox()).not.toBeNull();
    expect(field()).toBeNull();
  });

  it('shows the placeholder while no option has the value', async () => {
    const { el } = await render(Picker);
    const [person] = [...el.querySelectorAll<HTMLButtonElement>('app-select button')];
    expect(person?.textContent?.trim()).toBe('Choose a person');
    expect(nameOf(person)).toBe('Person Choose a person');
  });

  it('takes its name from label without a form field', async () => {
    const { el } = await render(Picker);
    const [, role] = [...el.querySelectorAll<HTMLButtonElement>('app-select button')];
    expect(nameOf(role)).toBe('Role of Piotr Member');
  });

  it('keeps the search field outside the listbox role', async () => {
    const { el, settle } = await render(Picker);
    el.querySelector<HTMLButtonElement>('app-select button')?.click();
    await settle();
    const input = field();
    expect(input?.getAttribute('aria-label')).toBe('Find a person');
    expect(input?.closest('[role="listbox"]')).toBeNull();
    // A sibling before the listbox, and it has the focus when the list opens.
    expect(input && listbox() && input.compareDocumentPosition(listbox() as Node) & 4).toBeTruthy();
    expect(document.activeElement).toBe(input);
  });

  it('filters the options as the person types and says when nothing is left', async () => {
    const { el, settle } = await render(Picker);
    el.querySelector<HTMLButtonElement>('app-select button')?.click();
    await settle();
    type(field(), 'JAN');
    await settle();
    expect(options().map((option) => option.textContent?.trim())).toEqual([
      'Jan S.',
      'Jan S. – test account for the maintenance crew',
    ]);
    // Each person option shows their face.
    expect(options()[0]?.querySelector('app-face')).not.toBeNull();
    type(field(), 'xyz');
    await settle();
    expect(options()).toEqual([]);
    expect(
      document.querySelector('.cdk-overlay-container [role="status"]')?.textContent?.trim(),
    ).toBe('No match for “xyz”.');
  });

  it('moves from the field into the listbox with Arrow Down and chooses with Enter', async () => {
    const { fixture, el, settle, press } = await render(Picker);
    const trigger = el.querySelector<HTMLButtonElement>('app-select button');
    trigger?.click();
    await settle();
    type(field(), 'pio');
    await settle();
    await press(field(), 'ArrowDown', 40);
    expect(document.activeElement?.textContent?.trim()).toBe('Piotr');
    await press(document.activeElement, 'Enter', 13);
    expect([fixture.componentInstance.person(), listbox(), document.activeElement]).toEqual([
      'p',
      null,
      trigger,
    ]);
    expect(trigger?.textContent?.trim()).toBe('Piotr');
  });

  it('clears the field on the first Escape and closes on the second, keeping the value', async () => {
    const { fixture, el, settle, press } = await render(Picker);
    const trigger = el.querySelector<HTMLButtonElement>('app-select button');
    trigger?.click();
    await settle();
    type(field(), 'jan');
    await settle();
    await press(field(), 'Escape', 27);
    expect([field()?.value, options().length]).toEqual(['', 4]);
    await press(field(), 'Escape', 27);
    expect([listbox(), document.activeElement, fixture.componentInstance.person()]).toEqual([
      null,
      trigger,
      null,
    ]);
  });

  it('is busy with the old label and does not open', async () => {
    const { fixture, el, settle, press } = await render(Picker);
    fixture.componentInstance.busy.set(true);
    await settle();
    const [, role] = [...el.querySelectorAll<HTMLButtonElement>('app-select button')];
    expect([role?.getAttribute('aria-busy'), role?.textContent?.trim()]).toEqual([
      'true',
      'Member',
    ]);
    role?.click();
    await settle();
    await press(role, 'Enter', 13);
    expect(listbox()).toBeNull();
  });

  it('names its search field by its label when no searchLabel is given', async () => {
    const { el, settle } = await render(Empty);
    el.querySelector<HTMLButtonElement>('app-select button')?.click();
    await settle();
    expect(field()?.getAttribute('aria-label')).toBe('Person to add');
  });

  it('says it has nothing to offer, not "No match for “”", while its list is empty and nothing was typed', async () => {
    const { el, settle } = await render(Empty);
    const [plain, own] = [...el.querySelectorAll<HTMLButtonElement>('app-select button')];
    const said = () =>
      document.querySelector('.cdk-overlay-container [role="status"]')?.textContent?.trim();
    plain?.click();
    await settle();
    expect(said()).toBe('Nothing to choose from.');
    // A second click on the trigger closes it.
    plain?.click();
    await settle();
    own?.click();
    await settle();
    expect(said()).toBe('Everyone is already a member.');
    type(field(), 'xyz');
    await settle();
    expect(said()).toBe('Everyone is already a member.');
  });

  it('puts focus on its trigger when asked', async () => {
    const { fixture, el, settle } = await render(Picker);
    fixture.debugElement.query((node) => node.name === 'app-select').componentInstance.focus();
    await settle();
    expect(document.activeElement).toBe(el.querySelector('app-select button'));
  });
});
