import { CdkConnectedOverlay } from '@angular/cdk/overlay';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { PersonRef } from '@wilco/contracts';
import { Face } from '../atoms/face';
import { FIELD_CONTEXT } from '../atoms/field-context';
import { declared } from '../atoms/testing';
import { Select, SelectOptionTemplate, type SelectOption } from './select';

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

interface PersonOption extends SelectOption<string | null> {
  face: PersonRef | null;
}

/** The rail's assignee picker (issue-c-rail frames 01 to 05): the property look, a search, and a template that draws a face (not decorative: the select hides it) and the name. */
@Component({
  imports: [Select, SelectOptionTemplate, Face],
  template: `
    <app-select
      look="property"
      [options]="people"
      [(value)]="person"
      [searchable]="true"
      [searchLabel]="text.find"
      [label]="text.assignee"
      [noMatch]="nobody"
    >
      <ng-template
        appSelectOption
        [appSelectOptionOf]="people"
        let-option
        let-chosen="chosen"
        let-inTrigger="inTrigger"
      >
        <span class="drawn-person" [attr.data-chosen]="chosen" [attr.data-in-trigger]="inTrigger">
          @if (option.face; as face) {
            <app-face [person]="face" [size]="20" />
          }
          <span>{{ option.label }}</span>
        </span>
      </ng-template>
    </app-select>
    <app-select look="property" [options]="sizes" [(value)]="size" [label]="text.size" />
    <app-select
      look="property"
      [options]="sizes"
      [(value)]="size"
      [label]="text.size"
      [disabled]="true"
      [disabledReason]="text.locked"
    />
  `,
})
class Property {
  readonly person = signal<string | null>('p');
  readonly size = signal('L');
  protected readonly text = {
    find: 'Find a person',
    assignee: 'Assignee:',
    size: 'Size:',
    locked: 'You can no longer change issues in this project.',
  };
  protected readonly nobody = (query: string) => `Nobody matches “${query}”. Check the spelling.`;
  protected readonly people: readonly PersonOption[] = [
    { value: null, label: 'Unassigned', face: null },
    { value: 'a', label: 'Anna K.', face: { id: 'a', name: 'Anna K.', image: null } },
    { value: 'p', label: 'Piotr', face: { id: 'p', name: 'Piotr', image: null } },
    {
      value: 'jt',
      label: 'Jan S. – test account for the maintenance crew',
      face: { id: 'jt', name: 'Jan S. – test account for the maintenance crew', image: null },
    },
  ];
  protected readonly sizes: readonly SelectOption<string>[] = [{ value: 'L', label: 'Large' }];
}

/** Options whose template draws a code before the name: CDK's type-ahead falls back to the option's text, which starts with the code, so only cdkOptionTypeaheadLabel lets "pi" reach Piotr. */
@Component({
  imports: [Select, SelectOptionTemplate],
  template: `
    <app-select look="property" [options]="people" [(value)]="person" [label]="text.assignee">
      <ng-template appSelectOption [appSelectOptionOf]="people" let-option>
        <span>{{ option.code }}</span><span>{{ option.label }}</span>
      </ng-template>
    </app-select>
  `,
})
class Coded {
  readonly person = signal('a');
  protected readonly text = { assignee: 'Assignee:' };
  protected readonly people: readonly (SelectOption<string> & { code: string })[] = [
    { value: 'a', label: 'Anna K.', code: 'x1' },
    { value: 'p', label: 'Piotr', code: 'x2' },
    { value: 't', label: 'Tom R.', code: 'x3' },
  ];
}

/** A value none of the options has: a person who left the project and is still the assignee. */
@Component({
  imports: [Select, SelectOptionTemplate],
  template: `
    <app-select
      look="property"
      [options]="people"
      [(value)]="person"
      [fallback]="gone"
      [label]="text.assignee"
    >
      <ng-template appSelectOption [appSelectOptionOf]="people" let-option>
        <span class="drawn-person">{{ option.label }}</span>
      </ng-template>
    </app-select>
  `,
})
class Departed {
  readonly person = signal<string | null>('t');
  protected readonly text = { assignee: 'Assignee:' };
  protected readonly people: readonly SelectOption<string | null>[] = [
    { value: null, label: 'Unassigned' },
    { value: 'a', label: 'Anna K.' },
  ];
  protected readonly gone: SelectOption<string | null> = { value: 't', label: 'Tom R.' };
}

/** The Parent row's menu (epics design, "The web: the Parent row"): a hint under the search, a wider panel, and the words typed told to the page, which asks the server beyond the epics it holds. */
@Component({
  imports: [Select],
  template: `<app-select
    look="property"
    [options]="epics"
    [(value)]="epic"
    searchable
    [hint]="text.hint"
    [menuMin]="360"
    (searched)="typed.push($event)"
    [label]="text.parent"
  />`,
})
class Hinted {
  protected readonly text = { hint: 'Only epics of Dispatch can be parents.', parent: 'Parent:' };
  readonly epic = signal<string | null>(null);
  readonly typed: string[] = [];
  protected readonly epics: readonly SelectOption<string | null>[] = [
    { value: null, label: 'No epic' },
    { value: 'DSP-180', label: 'DSP-180, Billing export' },
  ];
}

/** People's role menu for the last active Owner: the other roles shown quiet, the reason after them, the select as wide as its value. */
@Component({
  imports: [Select],
  template: `<app-select
    look="property"
    snug
    [options]="roles"
    [(value)]="role"
    [note]="text.why"
    [label]="text.role"
  />`,
})
class Noted {
  protected readonly text = {
    why: 'You are the only active Owner.',
    role: 'Role of Anna K.',
  };
  readonly role = signal('Owner');
  protected readonly roles: readonly SelectOption<string>[] = [
    { value: 'Owner', label: 'Owner' },
    { value: 'Admin', label: 'Admin', disabled: true },
    { value: 'Member', label: 'Member', disabled: true },
  ];
}

/** The same, searchable: Enter in the search never chooses an option it cannot choose. */
@Component({
  imports: [Select],
  template: `<app-select [options]="roles" [(value)]="role" searchable [label]="text.role" />`,
})
class NotedSearch {
  protected readonly text = { role: 'Role of Anna K.' };
  readonly role = signal('Owner');
  protected readonly roles: readonly SelectOption<string>[] = [
    { value: 'Owner', label: 'Owner' },
    { value: 'Admin', label: 'Admin', disabled: true },
    { value: 'Member', label: 'Member' },
  ];
}

/** The parent sets the value: the select only tells a choice. */
@Component({
  imports: [Select],
  template: `<app-select
    look="property"
    [options]="sizes"
    [value]="size()"
    controlled
    (picked)="seen.push($event)"
    [label]="text.size"
  />`,
})
class Controlled {
  readonly size = signal('L');
  readonly seen: string[] = [];
  protected readonly text = { size: 'Size:' };
  protected readonly sizes: readonly SelectOption<string>[] = [
    { value: 'M', label: 'Medium' },
    { value: 'L', label: 'Large' },
  ];
}

/** The pill look (New issue dialog, variant B): a filled pill while a value is set, an outline while the chosen option is `unset`. */
@Component({
  imports: [Select, SelectOptionTemplate],
  template: `
    <app-select look="pill" [options]="people" [(value)]="person" [label]="text.assignee">
      <ng-template
        appSelectOption
        [appSelectOptionOf]="people"
        let-option
        let-inTrigger="inTrigger"
      >
        <span class="drawn-person">{{ inTrigger && option.unset ? text.word : option.label }}</span>
      </ng-template>
    </app-select>
  `,
})
class Pills {
  readonly person = signal<string | null>(null);
  protected readonly text = { assignee: 'Assignee:', word: 'Assignee' };
  protected readonly people: readonly SelectOption<string | null>[] = [
    { value: null, label: 'Unassigned', unset: true },
    { value: 'p', label: 'Piotr' },
  ];
}

/** A searchable select with its own ranking: an option is found by words its label does not show (a time zone by its offset), the best fit first. */
@Component({
  imports: [Select],
  template: `<app-select
    [options]="zones"
    [(value)]="zone"
    [searchable]="true"
    [label]="text"
    [rank]="byNote"
  />`,
})
class Ranked {
  readonly zone = signal('Asia/Tokyo');
  protected readonly text = 'Time zone';
  protected readonly zones: readonly (SelectOption<string> & { note: string })[] = [
    { value: 'Antarctica/Vostok', label: 'Vostok', note: '+5' },
    { value: 'Asia/Tokyo', label: 'Tokyo', note: '+9' },
    { value: 'Asia/Kolkata', label: 'Kolkata', note: '+5:30' },
  ];
  protected readonly byNote = (option: { label: string; note: string }, query: string) =>
    option.note === query
      ? 0
      : option.label.toLowerCase().startsWith(query)
        ? 0
        : option.label.toLowerCase().includes(query)
          ? 1
          : -1;
}

const listbox = () => document.querySelector<HTMLElement>('[role="listbox"]');
const options = () => [...(listbox()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
/** The text a screen reader takes from an element's content: aria-hidden subtrees left out, an image's aria-label in its place. */
const spoken = (node: Node | null | undefined): string => {
  if (!node) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  const element = node as Element;
  if (element.getAttribute?.('aria-hidden') === 'true') return '';
  if (element.getAttribute?.('role') === 'img') return ` ${element.getAttribute('aria-label')} `;
  return [...node.childNodes].map(spoken).join('');
};
const said = (node: Node | null | undefined) => spoken(node).replace(/\s+/g, ' ').trim();
/** The name aria-labelledby gives: each referenced element's text, read even when the element is hidden itself (the accessible name computation follows hidden ids), its hidden descendants still left out. */
const nameOf = (node: Element | null | undefined) =>
  (node?.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => [...(document.getElementById(id)?.childNodes ?? [])].map(spoken).join(''))
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .join(' ');

const field = () => document.querySelector<HTMLInputElement>('.cdk-overlay-container input');
const type = (input: HTMLInputElement | null, text: string) => {
  if (!input) return;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

/** A value among others on a list's row (the Ideas row's facts): the property look, quiet. */
@Component({
  imports: [Select],
  template: `<app-select
    look="property"
    quiet
    [options]="sizes"
    [(value)]="size"
    [label]="'Size:'"
  />`,
})
class Quiet {
  readonly size = signal('L');
  protected readonly sizes: SelectOption<string>[] = [
    { value: 'M', label: 'Medium' },
    { value: 'L', label: 'Large' },
  ];
}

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

  it('shows a value none of its options has through its fallback, and does not offer it', async () => {
    const { trigger, settle, fixture } = await render(Departed);
    const shown = [nameOf(trigger), trigger?.querySelector('.drawn-person')?.textContent?.trim()];
    trigger?.click();
    await settle();
    expect([...shown, options().map((option) => said(option))]).toEqual([
      'Assignee: Tom R.',
      'Tom R.',
      ['Unassigned', 'Anna K.'],
    ]);
    // A fallback that is not the value is not drawn: the placeholder rule holds.
    fixture.componentInstance.person.set('a');
    await settle();
    expect(nameOf(trigger)).toBe('Assignee: Anna K.');
  });

  it('draws a hairline before an option marked divided (a Clear after the choices), and only there', async () => {
    @Component({
      imports: [Select],
      template: `<app-select label="Customer" i18n-label [options]="choices" [(value)]="value" />`,
    })
    class Divided {
      readonly value = signal('n');
      protected readonly choices: readonly SelectOption<string>[] = [
        { value: 'n', label: 'Northwind' },
        { value: 'c', label: 'Contoso Ltd' },
        { value: '', label: 'Clear', divided: true },
      ];
    }
    const { trigger, settle } = await render(Divided);
    trigger?.click();
    await settle();
    expect(options().map((option) => option.classList.contains('divided'))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('closes, with focus on the trigger, when the chosen option is clicked or chosen with Enter', async () => {
    const { trigger, settle, fixture, press } = await render(Controlled);
    trigger?.click();
    await settle();
    options()[1]?.click();
    await settle();
    const clicked = [listbox(), document.activeElement === trigger];
    trigger?.click();
    await settle();
    options()[1]?.focus();
    await press(options()[1], 'Enter', 13);
    expect([...clicked, listbox(), fixture.componentInstance.seen]).toEqual([
      null,
      true,
      null,
      ['L', 'L'],
    ]);
  });

  it('leaves its value to its parent when controlled, and tells every choice through picked', async () => {
    const { trigger, settle, fixture } = await render(Controlled);
    trigger?.click();
    await settle();
    options()[0]?.click();
    await settle();
    // The parent did not take Medium: Large stays drawn.
    expect([fixture.componentInstance.seen, nameOf(trigger)]).toEqual([['M'], 'Size: Large']);
  });

  it('takes its name from label without a form field', async () => {
    const { el } = await render(Picker);
    const [, role] = [...el.querySelectorAll<HTMLButtonElement>('app-select button')];
    expect(nameOf(role)).toBe('Role of Piotr Member');
    // The label names the trigger only: hidden itself, so a reader does not say it once more before the button.
    const [labelId] = (role?.getAttribute('aria-labelledby') ?? '').split(' ');
    expect(document.getElementById(labelId ?? '')?.getAttribute('aria-hidden')).toBe('true');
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

  it('filters and orders by its own rank when given one, with what was typed trimmed', async () => {
    const { el, settle } = await render(Ranked);
    el.querySelector<HTMLButtonElement>('app-select button')?.click();
    await settle();
    type(field(), ' +5:30 ');
    await settle();
    expect(options().map((option) => option.textContent?.trim())).toEqual(['Kolkata']);
    type(field(), 'tok');
    await settle();
    expect(options().map((option) => option.textContent?.trim())).toEqual(['Tokyo', 'Vostok']);
    type(field(), 'xyz');
    await settle();
    expect(options()).toEqual([]);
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

  it('puts focus on a shown option when Arrow Down follows the typing before the list has rendered', async () => {
    const { el, settle } = await render(Picker);
    el.querySelector<HTMLButtonElement>('app-select button')?.click();
    await settle();
    type(field(), 'jan');
    await settle();
    // A second search that filters the chosen and the active option out, and Arrow Down in the same instant.
    type(field(), 'pio');
    field()?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        keyCode: 40,
        bubbles: true,
        cancelable: true,
      }),
    );
    await settle();
    expect([
      document.activeElement?.getAttribute('role'),
      document.activeElement?.textContent?.trim(),
    ]).toEqual(['option', 'Piotr']);
  });

  it('goes with Arrow Down to the first option shown, the one Enter would choose, when what was typed also matches the chosen option further down', async () => {
    const { fixture, el, settle, press } = await render(Ranked);
    el.querySelector<HTMLButtonElement>('app-select button')?.click();
    await settle();
    type(field(), 'o');
    await settle();
    expect(options().map((option) => option.textContent?.trim())).toEqual([
      'Vostok',
      'Tokyo',
      'Kolkata',
    ]);
    // While the search field has the focus, the row Enter would choose is marked, and only it.
    expect(options().map((option) => option.classList.contains('next'))).toEqual([
      true,
      false,
      false,
    ]);
    await press(field(), 'ArrowDown', 40);
    expect(document.activeElement?.textContent?.trim()).toBe('Vostok');
    expect(options().some((option) => option.classList.contains('next'))).toBe(false);
    // The listbox's keyboard goes on from there.
    await press(document.activeElement, 'ArrowDown', 40);
    expect(document.activeElement?.textContent?.trim()).toBe('Tokyo');
    await press(document.activeElement, 'ArrowUp', 38);
    await press(document.activeElement, 'Enter', 13);
    expect(fixture.componentInstance.zone()).toBe('Antarctica/Vostok');
  });

  it('marks no row while nothing is typed, and goes with Arrow Down to the chosen option then', async () => {
    const { el, settle, press } = await render(Ranked);
    el.querySelector<HTMLButtonElement>('app-select button')?.click();
    await settle();
    expect(options().some((option) => option.classList.contains('next'))).toBe(false);
    await press(field(), 'ArrowDown', 40);
    expect(document.activeElement?.textContent?.trim()).toBe('Tokyo');
  });

  it('chooses the first option shown with Enter in the search field, and nothing while the field is empty', async () => {
    const { fixture, el, settle } = await render(Picker);
    const trigger = el.querySelector<HTMLButtonElement>('app-select button');
    const enter = () => {
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        keyCode: 13,
        bubbles: true,
        cancelable: true,
      });
      field()?.dispatchEvent(event);
      return event;
    };
    trigger?.click();
    await settle();
    // Nothing typed: Enter keeps the list open and chooses nothing (it would pick the first person by accident), and never submits a form around the select.
    const early = enter();
    await settle();
    expect([early.defaultPrevented, fixture.componentInstance.person(), options().length]).toEqual([
      true,
      null,
      4,
    ]);
    // Nothing matches: nothing to choose, the list stays open with its sentence.
    type(field(), 'xyz');
    await settle();
    enter();
    await settle();
    expect([fixture.componentInstance.person(), field()?.value]).toEqual([null, 'xyz']);
    type(field(), 'jan');
    await settle();
    const event = enter();
    await settle();
    expect([
      event.defaultPrevented,
      fixture.componentInstance.person(),
      listbox(),
      document.activeElement,
    ]).toEqual([true, 'j', null, trigger]);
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

  describe('the property look and the option template', () => {
    const triggers = (el: HTMLElement) => [
      ...el.querySelectorAll<HTMLButtonElement>('app-select button[aria-haspopup="listbox"]'),
    ];
    const drawn = (root: ParentNode | null | undefined) => [
      ...(root?.querySelectorAll<HTMLElement>('.drawn-person') ?? []),
    ];

    it("renders each option and the trigger's value through the option template, with the chosen flag", async () => {
      const { el, settle } = await render(Property);
      const [assignee] = triggers(el);
      const [inTrigger] = drawn(assignee);
      expect([
        inTrigger?.textContent?.trim(),
        inTrigger?.dataset['chosen'],
        inTrigger?.dataset['inTrigger'],
      ]).toEqual(['Piotr', 'true', 'true']);
      assignee?.click();
      await settle();
      expect(
        options().map((option) => {
          const [look] = drawn(option);
          return [look?.textContent?.trim(), look?.dataset['chosen'], look?.dataset['inTrigger']];
        }),
      ).toEqual([
        ['Unassigned', 'false', 'false'],
        ['Anna K.', 'false', 'false'],
        ['Piotr', 'true', 'false'],
        ['Jan S. – test account for the maintenance crew', 'false', 'false'],
      ]);
      // The check stays the select's, after the template, on the chosen option only.
      expect(options().map((option) => option.querySelector('app-icon') !== null)).toEqual([
        false,
        false,
        true,
        false,
      ]);
      // A person without an image gets their drawing.
      expect(options()[1]?.querySelector('app-face svg')).not.toBeNull();
    });

    it('falls back to the label as text without a template', async () => {
      const { el, settle } = await render(Property);
      const [, size] = triggers(el);
      expect([said(size), drawn(size)]).toEqual(['Large', []]);
      size?.click();
      await settle();
      // One option: still a listbox, the chosen one with its check.
      expect(
        options().map((option) => [said(option), option.getAttribute('aria-selected')]),
      ).toEqual([['Large', 'true']]);
    });

    it("keeps the option's accessible name its label when the template draws a face or glyph", async () => {
      const { el, settle, press } = await render(Property);
      const [assignee] = triggers(el);
      assignee?.click();
      await settle();
      // The face would add "Piotr" a second time: the template is hidden and the label is said once.
      expect(options().map(said)).toEqual([
        'Unassigned',
        'Anna K.',
        'Piotr',
        'Jan S. – test account for the maintenance crew',
      ]);
      expect(
        options()[2]?.querySelector('app-face')?.closest('[aria-hidden="true"]'),
      ).not.toBeNull();
      // Type-ahead reads the label: "an" reaches Anna K. from the list.
      await press(field(), 'ArrowDown', 40);
      for (const [key, code] of [
        ['a', 65],
        ['n', 78],
      ] as const)
        await press(document.activeElement, key, code);
      // Past the type-ahead's wait for more keys.
      await vi.waitFor(() => expect(said(document.activeElement)).toBe('Anna K.'));
    });

    it('reaches an option by type-ahead on its label when the template draws other text first', async () => {
      const { el, settle, press } = await render(Coded);
      triggers(el)[0]?.click();
      await settle();
      expect(document.activeElement?.textContent).toContain('Anna K.');
      for (const [key, code] of [
        ['p', 80],
        ['i', 73],
      ] as const)
        await press(document.activeElement, key, code);
      // Past the type-ahead's wait for more keys.
      await vi.waitFor(() => expect(said(document.activeElement)).toBe('Piotr'));
    });

    it('draws the property look with its chevron, and the field look unchanged', async () => {
      const { el, settle } = await render(Property);
      const hosts = [...el.querySelectorAll('app-select')];
      expect(hosts.map((host) => host.getAttribute('data-look'))).toEqual([
        'property',
        'property',
        'property',
      ]);
      const [assignee, size, locked] = triggers(el);
      expect(
        [assignee, size, locked].map((trigger) => [
          trigger?.classList.contains('wl-prop'),
          trigger?.querySelector('app-icon') !== null,
        ]),
      ).toEqual([
        [true, true],
        [true, true],
        // Read-only in the rail: no chevron, as issue-c-rail frame 07 draws a value that cannot change.
        [true, false],
      ]);
      assignee?.click();
      await settle();
      expect(document.querySelector('.cdk-overlay-container .panel')?.classList).toContain(
        'panel--property',
      );
      assignee?.click();
      await settle();
      // The field look keeps milestone 5's trigger and panel: none of the property look's hooks.
      const field = await render();
      expect(
        [...field.el.querySelectorAll('app-select')].map((host) => host.getAttribute('data-look')),
      ).toEqual(['field', 'field']);
      expect(
        [field.trigger, field.disabled].map((trigger) => [
          trigger?.classList.contains('wl-prop'),
          trigger?.querySelector('app-icon') !== null,
        ]),
      ).toEqual([
        [false, true],
        [false, true],
      ]);
      field.trigger?.click();
      await field.settle();
      const panel = document.querySelector('.cdk-overlay-container .panel');
      expect([panel?.classList.contains('panel--property'), panel === null]).toEqual([
        false,
        false,
      ]);
    });

    it("opens the property panel at least --select-menu-min wide, aligned to the trigger's end", async () => {
      const { fixture, el, settle } = await render(Property);
      const [assignee] = triggers(el);
      assignee?.click();
      await settle();
      const overlay = fixture.debugElement
        .queryAllNodes(By.directive(CdkConnectedOverlay))[0]
        ?.injector.get(CdkConnectedOverlay);
      expect(
        overlay?.positions.map(({ originX, overlayX, originY, overlayY }) => [
          originX,
          overlayX,
          originY,
          overlayY,
        ]),
      ).toEqual([
        ['end', 'end', 'bottom', 'top'],
        ['end', 'end', 'top', 'bottom'],
      ]);
      // The pane takes the panel's width, which is max(trigger, --select-menu-min) in its styles.
      const panel = document.querySelector<HTMLElement>('.cdk-overlay-container .panel');
      expect([overlay?.width, panel?.classList.contains('panel--property')]).toEqual([
        'auto',
        true,
      ]);
      expect(panel?.style.getPropertyValue('--select-trigger-width')).toMatch(/px$/);
      // A panel wider than the room beside its trigger (a 360 px menu at 390) is pushed inside the viewport, 16 px from its edges, and never wider than it.
      expect([
        overlay?.push,
        overlay?.viewportMargin,
        declared(panel!, '--menu-min-width').split(' | ').at(-1),
      ]).toEqual([
        true,
        { top: 16, start: 16 },
        'min(var(--select-menu-min), 100vw - 2 * var(--space-16))',
      ]);
      // A long list scrolls inside itself, under the search field, instead of running off the screen.
      expect(getComputedStyle(listbox() as HTMLElement).overflowY).toBe('auto');
    });

    it('shows its hint under the search, opens at least menuMin wide and tells what was typed', async () => {
      const { fixture, el, settle } = await render(Hinted);
      el.querySelector('app-select button')?.dispatchEvent(new MouseEvent('click'));
      await settle();
      const panel = document.querySelector<HTMLElement>('.cdk-overlay-container .panel');
      const hint = panel?.querySelector('.wl-hint');
      type(field(), 'bill');
      await settle();
      expect([
        hint?.textContent?.trim(),
        hint?.previousElementSibling?.tagName.toLowerCase(),
        panel?.style.getPropertyValue('--select-menu-min'),
        fixture.componentInstance.typed,
      ]).toEqual(['Only epics of Dispatch can be parents.', 'app-search-field', '360px', ['bill']]);
    });

    it('shows the options it cannot choose quiet, says why after them, and stays as wide as its value', async () => {
      const { fixture, el, settle } = await render(Noted);
      expect(el.querySelector('app-select')?.hasAttribute('data-snug')).toBe(true);
      el.querySelector('app-select button')?.dispatchEvent(new MouseEvent('click'));
      await settle();
      const list = document.querySelector<HTMLElement>('.cdk-overlay-container [role="listbox"]');
      const options = [...(list?.querySelectorAll('[role="option"]') ?? [])];
      const note = document.getElementById(list?.getAttribute('aria-describedby') ?? '');
      expect([
        options.map((option) => option.getAttribute('aria-disabled')),
        note?.textContent?.trim(),
        note?.previousElementSibling === list,
      ]).toEqual([['false', 'true', 'true'], 'You are the only active Owner.', true]);
      (options[1] as HTMLElement).click();
      await settle();
      expect(fixture.componentInstance.role()).toBe('Owner');
    });

    it('never chooses an option it cannot choose with Enter in its search, and takes the first it can', async () => {
      const { fixture, el, settle } = await render(NotedSearch);
      el.querySelector('app-select button')?.dispatchEvent(new MouseEvent('click'));
      await settle();
      const enter = () =>
        field()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      type(field(), 'adm');
      await settle();
      enter();
      await settle();
      expect(fixture.componentInstance.role()).toBe('Owner');
      type(field(), 'm');
      await settle();
      enter();
      await settle();
      expect(fixture.componentInstance.role()).toBe('Member');
    });

    it('says the no-match sentence it is given', async () => {
      const { el, settle } = await render(Property);
      triggers(el)[0]?.click();
      await settle();
      type(field(), ' xyz ');
      await settle();
      expect(
        document.querySelector('.cdk-overlay-container [role="status"]')?.textContent?.trim(),
      ).toBe('Nobody matches “xyz”. Check the spelling.');
    });

    it('takes its name from label and keeps the visible value in it', async () => {
      const { fixture, el, settle } = await render(Property);
      const [assignee, size] = triggers(el);
      expect([nameOf(assignee), nameOf(size)]).toEqual(['Assignee: Piotr', 'Size: Large']);
      // Unassigned (null) chosen: the template draws it in the trigger, and the name says it.
      fixture.componentInstance.person.set(null);
      await settle();
      expect([drawn(assignee)[0]?.textContent?.trim(), nameOf(assignee)]).toEqual([
        'Unassigned',
        'Assignee: Unassigned',
      ]);
      // A long name stays whole in the name, whatever the trigger shows.
      fixture.componentInstance.person.set('jt');
      await settle();
      expect(nameOf(assignee)).toBe('Assignee: Jan S. – test account for the maintenance crew');
    });

    it('filters by the label with search and keeps the template', async () => {
      const { el, settle } = await render(Property);
      triggers(el)[0]?.click();
      await settle();
      type(field(), 'pi');
      await settle();
      expect(options().map((option) => drawn(option)[0]?.textContent?.trim())).toEqual(['Piotr']);
    });
  });

  describe('the pill look', () => {
    it('draws a pill without a chevron, as an outline while the chosen option is unset and filled once a value is set, named by the property and its value', async () => {
      const { fixture, el, trigger, settle } = await render(Pills);
      const look = () => [
        el.querySelector('app-select')?.getAttribute('data-look'),
        trigger?.classList.contains('pill'),
        trigger?.classList.contains('unset'),
        trigger?.querySelector('app-icon') !== null,
        trigger?.querySelector('.drawn-person')?.textContent?.trim(),
        nameOf(trigger),
      ];
      expect(look()).toEqual(['pill', true, true, false, 'Assignee', 'Assignee: Unassigned']);
      fixture.componentInstance.person.set('p');
      await settle();
      expect(look()).toEqual(['pill', true, false, false, 'Piotr', 'Assignee: Piotr']);
    });

    it('opens the property panel from its start, falls back to its end, and keeps the keyboard and focus return', async () => {
      const { fixture, el, trigger, press } = await render(Pills);
      await press(trigger, 'ArrowDown', 40);
      const overlay = fixture.debugElement
        .queryAllNodes(By.directive(CdkConnectedOverlay))[0]
        ?.injector.get(CdkConnectedOverlay);
      expect([
        overlay?.positions.map(({ originX, originY }) => [originX, originY]),
        document
          .querySelector('.cdk-overlay-container .panel')
          ?.classList.contains('panel--property'),
        said(document.activeElement),
      ]).toEqual([
        [
          ['start', 'bottom'],
          ['start', 'top'],
          ['end', 'bottom'],
          ['end', 'top'],
        ],
        true,
        'Unassigned',
      ]);
      await press(document.activeElement, 'ArrowDown', 40);
      await press(document.activeElement, 'Enter', 13);
      expect([
        fixture.componentInstance.person(),
        listbox(),
        document.activeElement === el.querySelector('app-select button'),
      ]).toEqual(['p', null, true]);
    });
  });

  it('puts focus on its trigger when asked', async () => {
    const { fixture, el, settle } = await render(Picker);
    fixture.debugElement.query((node) => node.name === 'app-select').componentInstance.focus();
    await settle();
    expect(document.activeElement).toBe(el.querySelector('app-select button'));
  });

  it('draws the quiet property look without its chevron, its panel opening from the value’s start', async () => {
    const { fixture, trigger, settle } = await render(Quiet);
    expect([trigger?.classList.contains('wl-prop'), trigger?.querySelector('app-icon')]).toEqual([
      true,
      null,
    ]);
    trigger?.click();
    await settle();
    const overlay = fixture.debugElement
      .queryAllNodes(By.directive(CdkConnectedOverlay))[0]
      ?.injector.get(CdkConnectedOverlay);
    expect(overlay?.positions[0]).toMatchObject({ originX: 'start', overlayX: 'start' });
  });
});
