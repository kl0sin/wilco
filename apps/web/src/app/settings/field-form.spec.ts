import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ChangeField, CreateField, CustomField } from '@wilco/contracts';
import { FieldForm } from './field-form';
import { customer, due } from './testing';

type Sent = CreateField | Omit<ChangeField, 'version'>;

@Component({
  imports: [FieldForm],
  template: `<app-field-form
    [field]="field()"
    [busy]="busy()"
    [errors]="errors()"
    [embedded]="embedded()"
    (submitted)="sent.push($event)"
    (cancelled)="cancelled = cancelled + 1"
  />`,
})
class Host {
  readonly field = signal<CustomField | null>(null);
  readonly busy = signal(false);
  readonly embedded = signal(false);
  readonly errors = signal<Readonly<Record<string, string>>>({});
  readonly sent: Sent[] = [];
  cancelled = 0;
}

const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';

async function render(field: CustomField | null = null, embedded = false) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.field.set(field);
  fixture.componentInstance.embedded.set(embedded);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const host = fixture.componentInstance;
  const settle = () => fixture.whenStable();
  const input = (name: string) => el.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  const type = async (target: HTMLInputElement | null | undefined, value: string) => {
    if (!target) throw new Error('no field');
    target.value = value;
    target.dispatchEvent(new Event('input'));
    await settle();
  };
  /** A button by its accessible name (its label, or its words). */
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => (node.getAttribute('aria-label') ?? text(node)) === name,
    );
  const rows = () =>
    [...el.querySelectorAll<HTMLElement>('.option')].map((row) => {
      const field = row.querySelector<HTMLInputElement>('input[name="option"]');
      return field ? field.value : `${text(row.querySelector('.retired-label'))} (retired)`;
    });
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
  };
  const chooseType = async (words: string) => {
    el.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')?.click();
    await settle();
    options()
      .find((option) => text(option) === words)
      ?.click();
    await settle();
  };
  return { fixture, el, host, settle, input, type, button, rows, submit, chooseType };
}

describe('FieldForm', () => {
  it('offers the seven types in words', async () => {
    const { el, settle } = await render();
    expect(text(el.querySelector('h2'))).toBe('Create field');
    el.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')?.click();
    await settle();
    expect(options().map(text)).toEqual([
      'Text',
      'Number',
      'Date',
      'Checkbox',
      'Select',
      'Multi-select',
      'Person',
    ]);
    expect(text(el.querySelector('.type .wl-hint'))).toBe(
      'The type cannot change after the field is created.',
    );
  });

  it('shows the options editor only for select types', async () => {
    const { el, chooseType } = await render();
    expect(el.querySelector('.options')).toBeNull();
    await chooseType('Select');
    expect(el.querySelector('.options legend')?.textContent?.trim()).toBe('Options');
    await chooseType('Multi-select');
    expect(el.querySelector('.options')).not.toBeNull();
    await chooseType('Date');
    expect(el.querySelector('.options')).toBeNull();
  });

  it('creates a field with its name, its type and its options in order, leaving empty new options out', async () => {
    const { host, input, type, button, submit, chooseType, el, settle } = await render();
    await type(input('name'), '  Customer ');
    await chooseType('Select');
    button('Add option')?.click();
    await settle();
    button('Add option')?.click();
    await settle();
    button('Add option')?.click();
    await settle();
    const fields = [...el.querySelectorAll<HTMLInputElement>('input[name="option"]')];
    await type(fields[0], 'Northwind');
    await type(fields[1], 'Contoso Ltd');
    // The third stays empty: it is left out.
    await submit();
    expect(host.sent).toEqual([
      {
        name: 'Customer',
        type: 'select',
        options: [
          { label: 'Northwind', color: 'st-todo' },
          { label: 'Contoso Ltd', color: 'st-reopened' },
        ],
      },
    ]);
  });

  it('asks for a name, and focuses the field', async () => {
    const { host, submit, input, el } = await render();
    await submit();
    expect(host.sent).toEqual([]);
    expect(text(el.querySelector('.wl-error'))).toBe('Enter a name.');
    expect(document.activeElement).toBe(input('name'));
  });

  it('adds, renames, recolours, moves and retires options, keeping their ids', async () => {
    const { host, input, type, button, submit, el, settle, rows } = await render(customer);
    expect(rows()).toEqual(['Northwind', 'Contoso Ltd', 'Fabrikam (retired)']);
    await type(input('name'), 'Client');
    const contoso = el.querySelectorAll<HTMLInputElement>('input[name="option"]')[1];
    await type(contoso, 'Contoso');
    // Contoso's colour: Pink, from the swatches in its row, named "Colour of Contoso".
    const row = contoso?.closest('.option');
    expect(text(row?.querySelector('legend'))).toBe('Colour of Contoso');
    row?.querySelector<HTMLInputElement>('input[type="radio"][value="st-readyqa"]')?.click();
    await settle();
    button('Move Contoso up')?.click();
    await settle();
    await vi.waitFor(() => expect(announced()).toBe('Contoso moved to position 1.'));
    button('Retire Northwind')?.click();
    await settle();
    button('Add option')?.click();
    await settle();
    await type(el.querySelectorAll<HTMLInputElement>('input[name="option"]')[1], 'Tailspin');
    expect(rows()).toEqual(['Contoso', 'Tailspin', 'Northwind (retired)', 'Fabrikam (retired)']);
    await submit();
    const [northwind, contosoLtd, fabrikam] = customer.options;
    expect(host.sent).toEqual([
      {
        name: 'Client',
        options: [
          { id: contosoLtd?.id, label: 'Contoso', color: 'st-readyqa', retired: false },
          { label: 'Tailspin', color: 'st-todo', retired: false },
          { id: northwind?.id, label: 'Northwind', color: 'st-review', retired: true },
          { id: fabrikam?.id, label: 'Fabrikam', color: 'st-closed', retired: true },
        ],
      },
    ]);
  });

  it('embedded in a menu panel, draws plain option rows: no type, no colours’ explanation, the heading for screen readers, one colour button per option and a quiet Retire', async () => {
    const { el, host, button, submit, settle } = await render(customer, true);
    expect(el.querySelector('.type')).toBeNull();
    expect(el.textContent).not.toContain('Each option has a colour');
    expect(el.querySelector('h2')?.classList.contains('tw:sr-only')).toBe(true);
    expect(el.querySelector('app-swatch-group')).toBeNull();
    const rows = [...el.querySelectorAll<HTMLElement>('.option:not(.retired)')];
    expect(rows.map((row) => row.querySelectorAll('app-status-colour button').length)).toEqual([
      1, 1,
    ]);
    expect(button('Retire Northwind')?.classList.contains('wl-btn--ghost')).toBe(true);
    // The colour: the button names the option and its look, and opens all eight colours.
    const colour = rows[1]!.querySelector<HTMLButtonElement>('app-status-colour button')!;
    expect(colour.getAttribute('aria-label')).toMatch(/^Colour of Contoso Ltd: /);
    colour.click();
    await settle();
    const radios = [
      ...document.querySelectorAll<HTMLInputElement>('.cdk-overlay-pane input[type="radio"]'),
    ];
    expect(radios.length).toBe(8);
    radios.find((radio) => radio.value === 'st-readyqa')!.click();
    await settle();
    await submit();
    expect((host.sent[0] as { options: { color: string }[] }).options[1]!.color).toBe('st-readyqa');
  });

  it('never removes a stored option: Retire for one with an id, Remove for a new one', async () => {
    const { button, settle, rows, el } = await render(customer);
    expect([button('Retire Northwind'), button('Remove Northwind')].map(Boolean)).toEqual([
      true,
      false,
    ]);
    button('Add option')?.click();
    await settle();
    await settle();
    const fresh = el.querySelectorAll<HTMLInputElement>('input[name="option"]')[2];
    fresh!.value = 'Tailspin';
    fresh!.dispatchEvent(new Event('input'));
    await settle();
    expect([button('Retire Tailspin'), button('Remove Tailspin')].map(Boolean)).toEqual([
      false,
      true,
    ]);
    button('Remove Tailspin')?.click();
    await settle();
    expect(rows()).toEqual(['Northwind', 'Contoso Ltd', 'Fabrikam (retired)']);
  });

  it('shows a retired option struck through with "Retired" and Restore, and restores it among the active ones', async () => {
    const { el, button, settle, rows } = await render(customer);
    const retired = [...el.querySelectorAll('.option')].at(-1);
    expect([
      retired?.querySelector('s.retired-label')?.textContent?.trim(),
      text(retired?.querySelector('app-chip')),
      !!button('Restore Fabrikam'),
    ]).toEqual(['Fabrikam', 'Retired', true]);
    button('Restore Fabrikam')?.click();
    await settle();
    expect(rows()).toEqual(['Northwind', 'Contoso Ltd', 'Fabrikam']);
  });

  it('says "Each option once." on the repeated option, and the server’s "A field named Customer exists."', async () => {
    const { host, fixture, el, button, settle, type, submit, input } = await render(customer);
    button('Add option')?.click();
    await settle();
    const fresh = el.querySelectorAll<HTMLInputElement>('input[name="option"]')[2];
    await type(fresh, ' northwind ');
    await submit();
    expect(host.sent).toEqual([]);
    expect(text(fresh?.closest('app-form-field')?.querySelector('.wl-error'))).toBe(
      'Each option once.',
    );
    expect(document.activeElement).toBe(fresh);
    // A retired option may share its label with an active one.
    await type(fresh, 'Fabrikam');
    await submit();
    expect(host.sent).toHaveLength(1);
    host.errors.set({ name: 'taken' });
    await fixture.whenStable();
    await fixture.whenStable();
    expect(text(input('name')?.closest('app-form-field')?.querySelector('.wl-error'))).toBe(
      'A field named Customer exists.',
    );
  });

  it('shows the type as text when editing, with its note', async () => {
    const { el } = await render(due);
    expect(text(el.querySelector('h2'))).toBe('Edit Due');
    expect(el.querySelector('button[aria-haspopup="listbox"]')).toBeNull();
    expect(text(el.querySelector('.type-value'))).toBe('Date');
    expect(text(el.querySelector('.type .wl-hint'))).toBe(
      'The type cannot change after the field is created.',
    );
    expect(el.querySelector('.options')).toBeNull();
  });

  it('holds Add option at 50 options, retired ones included, and says why', async () => {
    const many: CustomField = {
      ...customer,
      options: Array.from({ length: 50 }, (_, index) => ({
        id: `019aa0c0-0000-7000-8000-${String(900 + index).padStart(12, '0')}`,
        label: `Option ${index + 1}`,
        color: 'st-todo' as const,
        retired: index >= 45,
      })),
    };
    const { el, button, rows } = await render(many);
    const add = button('Add option');
    expect(add?.getAttribute('aria-disabled')).toBe('true');
    const reason = document.getElementById(add?.getAttribute('aria-describedby') ?? '');
    expect(text(reason)).toBe('At most 50 options, retired ones included.');
    add?.click();
    expect(rows()).toHaveLength(50);
    expect(el.querySelectorAll('input[name="option"]')).toHaveLength(45);
  });

  it('drops the server’s "name taken" as soon as the name is edited, instead of naming what is being typed', async () => {
    const { host, fixture, input, type } = await render(customer);
    host.errors.set({ name: 'taken' });
    await fixture.whenStable();
    await type(input('name'), 'Customerz');
    expect(input('name')?.closest('app-form-field')?.querySelector('.wl-error')).toBeNull();
  });

  it('says every problem of a submit at once, focusing the first: the name, then the repeated option', async () => {
    const { el, button, settle, type, submit, input, host } = await render(customer);
    await type(input('name'), ' ');
    button('Add option')?.click();
    await settle();
    const fresh = el.querySelectorAll<HTMLInputElement>('input[name="option"]')[2];
    await type(fresh, 'Northwind');
    await submit();
    expect([
      host.sent,
      text(input('name')?.closest('app-form-field')?.querySelector('.wl-error')),
      text(fresh?.closest('app-form-field')?.querySelector('.wl-error')),
      document.activeElement === input('name'),
    ]).toEqual([[], 'Enter a name.', 'Each option once.', true]);
  });

  it('closes with Escape as Cancel does, but not while busy nor from the type’s open list', async () => {
    const { host, fixture, el, input, settle } = await render();
    const escape = (target: Element | null) =>
      target?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    el.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')?.click();
    await settle();
    escape(document.querySelector('[role="listbox"]'));
    await settle();
    expect(host.cancelled).toBe(0);
    host.busy.set(true);
    await fixture.whenStable();
    escape(input('name'));
    expect(host.cancelled).toBe(0);
    host.busy.set(false);
    await fixture.whenStable();
    escape(input('name'));
    expect(host.cancelled).toBe(1);
  });

  it('sends nothing and waits while busy; Cancel says so', async () => {
    const { host, fixture, button, submit, input, type } = await render(due);
    await type(input('name'), 'Due date');
    host.busy.set(true);
    await fixture.whenStable();
    await submit();
    expect(host.sent).toEqual([]);
    host.busy.set(false);
    await fixture.whenStable();
    button('Cancel')?.click();
    expect(host.cancelled).toBe(1);
  });

  it('keeps a 60-character name whole', async () => {
    const long = 'Abnahmebereitschaft der Lagerverwaltungssoftware am Standort';
    expect(long).toHaveLength(60);
    const { host, input, type, submit } = await render();
    await type(input('name'), long);
    await submit();
    expect(host.sent).toEqual([{ name: long, type: 'text' }]);
    expect(input('name')?.maxLength).toBe(60);
  });
});
