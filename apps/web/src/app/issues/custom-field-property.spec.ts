import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { CustomValue, PersonRef, ProjectField } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { FilterMenu } from '../ui/molecules/filter-menu';
import { CustomFieldProperty } from './custom-field-property';
import {
  CUSTOMER,
  DUE,
  ESTIMATE,
  NEEDS_DESIGN,
  PLATFORMS,
  RELEASE_NOTE,
  REVIEWER,
} from './testing';

const JAN: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null };
const PIOTR: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };

@Component({
  imports: [CustomFieldProperty],
  template: `<app-custom-field-property
    [field]="field()"
    [value]="value()"
    [people]="people"
    [canEdit]="canEdit()"
    [error]="error()"
    [glyphs]="glyphs()"
    [quietEmpty]="quiet()"
    [scale]="scale()"
    [emptyOptions]="emptyOptions()"
    (changed)="sent.push($event)"
  />`,
})
class Host {
  readonly field = signal<ProjectField>(CUSTOMER);
  readonly value = signal<CustomValue | null | undefined>(null);
  readonly canEdit = signal(true);
  readonly error = signal<string | null>(null);
  readonly glyphs = signal(true);
  readonly quiet = signal(false);
  readonly scale = signal(false);
  readonly emptyOptions = signal<string | undefined>(undefined);
  readonly people = [JAN, PIOTR];
  readonly sent: (CustomValue | null)[] = [];
}

const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
/** The words an element's aria-labelledby names, or its aria-label. */
const spoken = (part: Node | null | undefined): string =>
  [...(part?.childNodes ?? [])]
    .filter((child) => child.nodeType !== Node.COMMENT_NODE)
    .filter((child) => (child as Element).getAttribute?.('aria-hidden') !== 'true')
    .map((child) => (child.nodeType === Node.TEXT_NODE ? child.textContent : spoken(child)))
    .join('');
const nameOf = (node: Element | null | undefined) =>
  (
    node?.getAttribute('aria-label') ??
    (node?.getAttribute('aria-labelledby')
      ? (node.getAttribute('aria-labelledby') ?? '')
          .split(' ')
          .map((id) => spoken(document.getElementById(id)))
          .join(' ')
      : spoken((node as HTMLButtonElement | null)?.labels?.[0]))
  )
    .replace(/\s+/g, ' ')
    .trim();
const options = () =>
  [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')].map(
    (option) => option.querySelector('.tw\\:sr-only')?.textContent?.trim() ?? text(option),
  );
const choose = (words: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
    .find((option) => option.querySelector('.tw\\:sr-only')?.textContent?.trim() === words)
    ?.click();

const WHERE = 'Nothing to choose from. Add options in Columns › Options.';
/** The line an open menu with no option says. */
const said = () => text(document.querySelector('p.none'));

async function render(
  field: ProjectField,
  value: CustomValue | null | undefined,
  canEdit = true,
  look: { glyphs?: boolean; quiet?: boolean; scale?: boolean; emptyOptions?: string } = {},
) {
  TestBed.configureTestingModule({
    providers: [{ provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }],
  });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  host.field.set(field);
  host.value.set(value);
  host.canEdit.set(canEdit);
  host.glyphs.set(look.glyphs ?? true);
  host.quiet.set(look.quiet ?? false);
  host.scale.set(look.scale ?? false);
  host.emptyOptions.set(look.emptyOptions);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  const control = () => el.querySelector<HTMLElement>('app-custom-field-property button');
  const input = () => el.querySelector<HTMLInputElement>('app-custom-field-property input');
  const typeInto = async (value: string, key?: string) => {
    const field = input();
    if (!field) throw new Error('no input');
    field.value = value;
    field.dispatchEvent(new Event('input'));
    if (key) field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await settle();
  };
  return { fixture, el, host, settle, control, input, typeInto };
}

describe('CustomFieldProperty', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('names its control after the field and the value ("Customer: Northwind")', async () => {
    const { control } = await render(CUSTOMER, CUSTOMER.options[0]?.id);
    expect(nameOf(control())).toBe('Customer: Northwind');
  });

  it('offers active options only, with their colour dots, in a property select, and Clear last when it has a value', async () => {
    const { control, settle, host, el } = await render(CUSTOMER, CUSTOMER.options[0]?.id);
    control()?.click();
    await settle();
    expect(options()).toEqual(['Northwind', 'Contoso Ltd', 'Tailspin', 'Clear']);
    expect(document.querySelectorAll('[role="listbox"] app-status-glyph').length).toBe(3);
    expect(el.querySelector('app-select')?.getAttribute('look') ?? 'property').toBe('property');
    choose('Tailspin');
    await settle();
    expect(host.sent).toEqual([CUSTOMER.options[2]?.id]);
  });

  it('clears a value with the picker’s Clear item, and a text, number or date by emptying it', async () => {
    const select = await render(CUSTOMER, CUSTOMER.options[0]?.id);
    select.control()?.click();
    await select.settle();
    choose('Clear');
    await select.settle();
    expect(select.host.sent).toEqual([null]);
    TestBed.resetTestingModule();
    for (const [field, value] of [
      [RELEASE_NOTE, 'Fixed'],
      [ESTIMATE, 6],
      [DUE, '2026-12-12'],
    ] as const) {
      const { control, typeInto, host, settle } = await render(field, value);
      control()?.click();
      await settle();
      await typeInto('', 'Enter');
      expect(host.sent).toEqual([null]);
      TestBed.resetTestingModule();
    }
  });

  it('shows a retired value "(retired)" in the trigger, never offered', async () => {
    const { control, settle } = await render(CUSTOMER, CUSTOMER.options[3]?.id);
    expect(nameOf(control())).toBe('Customer: Fabrikam (retired)');
    control()?.click();
    await settle();
    expect(options()).not.toContain('Fabrikam');
  });

  it('sets a date with a native date input in the property look, and shows it as "12 Dec 2026"', async () => {
    const { control, input, typeInto, host, el, settle } = await render(DUE, '2026-12-12');
    expect(text(control())).toContain('12 Dec 2026');
    // The name holds the words shown (WCAG 2.5.3), not the ISO form.
    expect(nameOf(control())).toBe('Due: 12 Dec 2026');
    control()?.click();
    await settle();
    expect([input()?.type, input()?.value, document.activeElement]).toEqual([
      'date',
      '2026-12-12',
      input(),
    ]);
    await typeInto('2026-12-19', 'Enter');
    expect(host.sent).toEqual(['2026-12-19']);
    expect(el.querySelector('input')).toBeNull();
  });

  it('sets a number and text in place: Enter saves, Escape cancels', async () => {
    const number = await render(ESTIMATE, 6);
    expect(nameOf(number.control())).toBe('Estimate hours: 6');
    number.control()?.click();
    await number.settle();
    await number.typeInto('7,5', 'Enter');
    expect(number.host.sent).toEqual([7.5]);
    number.control()?.click();
    await number.settle();
    await number.typeInto('eight', 'Enter');
    expect(text(number.el.querySelector('.wl-error'))).toBe('Enter a number, like 6.');
    expect(number.host.sent).toEqual([7.5]);
    await number.typeInto('9', 'Escape');
    expect([number.host.sent, number.input(), document.activeElement]).toEqual([
      [7.5],
      null,
      number.control(),
    ]);
    TestBed.resetTestingModule();
    const note = await render(RELEASE_NOTE, null);
    note.control()?.click();
    await note.settle();
    await note.typeInto('  Sign-in now survives the background  ', 'Enter');
    expect(note.host.sent).toEqual(['Sign-in now survives the background']);
  });

  it('keeps a number that is no number open with its error when focus leaves, and lets focus go', async () => {
    const { el, control, settle, typeInto, input, host } = await render(ESTIMATE, 6);
    const after = document.body.appendChild(document.createElement('button'));
    control()?.click();
    await settle();
    await typeInto('eight');
    after.focus();
    input()?.dispatchEvent(new FocusEvent('blur'));
    await settle();
    expect([
      document.activeElement === after,
      input()?.value,
      text(el.querySelector('.wl-error')),
      host.sent,
    ]).toEqual([true, 'eight', 'Enter a number, like 6.', []]);
    after.remove();
  });

  it('sends nothing when the value typed is the one stored', async () => {
    const { control, settle, typeInto, host } = await render(ESTIMATE, 6);
    control()?.click();
    await settle();
    await typeInto(' 6 ', 'Enter');
    expect(host.sent).toEqual([]);
  });

  it('says No beside the switch of a checkbox never set, and as plain text (frames 02 and 07)', async () => {
    const { el, fixture, host } = await render(NEEDS_DESIGN, undefined);
    const shown = text(el.querySelector('.yes-no'));
    host.canEdit.set(false);
    await fixture.whenStable();
    expect([shown, text(el.querySelector('.read'))]).toEqual(['No', 'No']);
  });

  it('toggles a checkbox field with a switch named by the field', async () => {
    const { el, settle, host } = await render(NEEDS_DESIGN, true);
    const toggle = el.querySelector<HTMLElement>('[role="switch"]');
    expect([
      nameOf(toggle),
      toggle?.getAttribute('aria-checked'),
      text(el.querySelector('.yes-no')),
    ]).toEqual(['Needs design', 'true', 'Yes']);
    toggle?.click();
    await settle();
    expect(host.sent).toEqual([false]);
  });

  it('picks a person from the project’s people, and shows a stored person no longer offered as "Someone"', async () => {
    const { control, settle, host } = await render(REVIEWER, JAN.id);
    // A rail row is no form: "(optional)" is not drawn and not in the name.
    expect(nameOf(control())).toBe('Reviewer: Jan S.');
    control()?.click();
    await settle();
    expect(options()).toEqual(['Jan S.', 'Piotr', 'Clear']);
    choose('Piotr');
    await settle();
    expect(host.sent).toEqual([PIOTR.id]);
    TestBed.resetTestingModule();
    const gone = await render(REVIEWER, '019aa0c0-0000-7000-8000-000000000099');
    expect(nameOf(gone.control())).toBe('Reviewer: Someone');
  });

  it('picks options of a multi-select, saves when its menu closes, and clears them', async () => {
    const [ios, android, web] = PLATFORMS.options;
    const { control, settle, host } = await render(PLATFORMS, [ios!.id]);
    expect(nameOf(control())).toBe('Platforms: iOS');
    control()?.click();
    await settle();
    const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')];
    expect(items().map(text)).toEqual(['iOS', 'Android', 'Web']);
    items()[1]?.click();
    await settle();
    expect(host.sent).toEqual([]);
    document
      .querySelector('[role="menu"]')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    await settle();
    expect(host.sent).toEqual([[ios!.id, android!.id]]);
    void web;
    control()?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((item) => text(item) === 'Clear')
      ?.click();
    await settle();
    expect(host.sent.at(-1)).toBeNull();
  });

  it('says where options are added in the open menu of a select with none, when told', async () => {
    const { control, settle } = await render({ ...CUSTOMER, options: [] }, null, true, {
      emptyOptions: WHERE,
    });
    control()?.click();
    await settle();
    expect(said()).toBe(WHERE);
  });

  it('gives the same line to a multi-select’s menu, which says it while it has no option', async () => {
    const { fixture } = await render({ ...PLATFORMS, options: [] }, [], true, {
      emptyOptions: WHERE,
    });
    const menu = fixture.debugElement.query(By.directive(FilterMenu))
      .componentInstance as FilterMenu;
    expect(menu.emptyLabel()).toBe(WHERE);
  });

  it('draws each option’s glyph in the multi-select menu (settings-issue-fields frame 03)', async () => {
    const { control, settle } = await render(PLATFORMS, []);
    control()?.click();
    await settle();
    expect(
      [...document.querySelectorAll('[role="menuitemcheckbox"] app-status-glyph svg')].map(
        (glyph) => glyph.getAttribute('data-glyph'),
      ),
    ).toEqual(PLATFORMS.options.map((option) => option.color));
  });

  it('sends nothing when the same options are checked again, and keeps the options’ order', async () => {
    const [ios, android, web] = PLATFORMS.options;
    const { control, settle, host } = await render(PLATFORMS, [ios!.id, android!.id]);
    const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')];
    const close = async () => {
      document
        .querySelector('[role="menu"]')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
        );
      await settle();
    };
    control()?.click();
    await settle();
    items()[0]?.click();
    await settle();
    items()[0]?.click();
    await settle();
    await close();
    expect(host.sent).toEqual([]);
    control()?.click();
    await settle();
    items()[2]?.click();
    await settle();
    items()[0]?.click();
    await settle();
    items()[0]?.click();
    await settle();
    await close();
    expect(host.sent).toEqual([[ios!.id, android!.id, web!.id]]);
  });

  it('marks an empty required field "Required"', async () => {
    const { el, control } = await render(CUSTOMER, null);
    expect(nameOf(control())).toBe('Customer: None, Required');
    expect(text(el.querySelector('app-chip'))).toBe('Required');
    // Apart on screen, so the words shown are two words in the name too (axe label-content-name-mismatch).
    expect(control()?.textContent).toMatch(/None\s+Required/);
    TestBed.resetTestingModule();
    const optional = await render(DUE, null);
    expect(optional.el.querySelector('app-chip')).toBeNull();
  });

  it('shows the error under the row after a refused save, and describes its control with it', async () => {
    const { fixture, host, el, control } = await render(CUSTOMER, CUSTOMER.options[0]?.id);
    host.error.set('Choose a value for Customer; it is required.');
    await fixture.whenStable();
    const line = el.querySelector('.wl-error');
    expect(text(line)).toBe('Choose a value for Customer; it is required.');
    expect(control()?.getAttribute('aria-describedby')).toContain(line?.id);
  });

  it('is plain text when it cannot be edited', async () => {
    for (const [field, value, words] of [
      [CUSTOMER, CUSTOMER.options[0]?.id, 'Northwind'],
      [PLATFORMS, [PLATFORMS.options[0]?.id], 'iOS'],
      [DUE, '2026-12-12', '12 Dec 2026'],
      [ESTIMATE, 6, '6'],
      [NEEDS_DESIGN, true, 'Yes'],
      [REVIEWER, JAN.id, 'Jan S.'],
      [RELEASE_NOTE, null, 'None'],
    ] as const) {
      const { el } = await render(field, value as CustomValue, false);
      expect([
        text(el.querySelector('app-custom-field-property')),
        el.querySelector('button, input'),
      ]).toEqual([words, null]);
      TestBed.resetTestingModule();
    }
  });

  it('keeps a 2,000-character text on one line, with the whole text in its title and its name', async () => {
    const long = 'Sign-in survives the background. '.repeat(60).slice(0, 1999) + 'x';
    const { control } = await render(RELEASE_NOTE, long);
    expect([control()?.getAttribute('title'), nameOf(control())]).toEqual([
      long,
      `Release note: ${long}`,
    ]);
  });

  it('names an empty required in-place value and multi-select "None, Required", the words apart as drawn', async () => {
    const required = { ...RELEASE_NOTE, required: true };
    const note = await render(required, null);
    expect(nameOf(note.control())).toBe('Release note: None, Required');
    expect(note.control()?.textContent).toMatch(/None\s+Required/);
    TestBed.resetTestingModule();
    const multi = await render({ ...PLATFORMS, required: true }, []);
    expect(nameOf(multi.control())).toBe('Platforms: None, Required');
    expect(multi.control()?.textContent).toMatch(/None\s+Required/);
  });

  it('keeps the chips of a multi-select apart as words, as its name says them', async () => {
    const [ios, android] = PLATFORMS.options;
    const { control } = await render(PLATFORMS, [ios!.id, android!.id]);
    expect(nameOf(control())).toBe('Platforms: iOS, Android');
    expect(control()?.textContent).toMatch(/iOS\s+Android/);
  });

  it('keeps a date that is half deleted: badInput is "Enter a date", never a cleared value', async () => {
    const { control, input, settle, el, host } = await render(DUE, '2026-12-12');
    const deleteSegment = async (key?: string) => {
      const field = input();
      if (!field) throw new Error('no input');
      // What Chrome reports after one segment of a stored date is deleted (jsdom never sets badInput).
      Object.defineProperty(field, 'validity', { configurable: true, value: { badInput: true } });
      field.value = '';
      field.dispatchEvent(new Event('input'));
      if (key) field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await settle();
    };
    control()?.click();
    await settle();
    await deleteSegment('Enter');
    expect([host.sent, text(el.querySelector('.wl-error')), document.activeElement]).toEqual([
      [],
      'Enter a date, like 12 Dec 2026.',
      input(),
    ]);
    const after = document.body.appendChild(document.createElement('button'));
    after.focus();
    input()?.dispatchEvent(new FocusEvent('blur'));
    await settle();
    expect([host.sent, !!input(), document.activeElement === after]).toEqual([[], true, true]);
    after.remove();
  });

  it('describes the multi-select by its refusal, drawn once by the form field with its sign', async () => {
    const { fixture, host, el, control } = await render(PLATFORMS, [PLATFORMS.options[0]!.id]);
    host.error.set('Choose a value for Platforms; it is required.');
    await fixture.whenStable();
    const lines = el.querySelectorAll('.wl-error');
    expect(lines.length).toBe(1);
    expect(lines[0]?.closest('app-form-field')).not.toBeNull();
    expect(lines[0]?.querySelector('app-icon')).not.toBeNull();
    expect(control()?.getAttribute('aria-describedby')).toContain(lines[0]?.id);
  });

  it('ellipsizes a long option label in its trigger and read-only, with the whole label in its title', async () => {
    const word = 'Zulassungsprüfungsdokumentationsverantwortlicherin';
    const field = {
      ...CUSTOMER,
      options: [{ ...CUSTOMER.options[0]!, label: word }, ...CUSTOMER.options.slice(1)],
    };
    for (const canEdit of [true, false]) {
      const { el } = await render(field, field.options[0]!.id, canEdit);
      const label = el.querySelector<HTMLElement>('.option .option-text');
      expect([text(label), label?.closest('.option')?.getAttribute('title')]).toEqual([word, word]);
      TestBed.resetTestingModule();
    }
  });

  // Ideas polish 10: an idea's scale fields (Impact, Effort) draw the scale's ticks with the word, as the list's rows do; the select's behaviour and name stay.
  it('draws a scale field’s value as its ticks with the word, in the trigger and read-only, when told to', async () => {
    const levels = CUSTOMER.options.filter((option) => !option.retired).map((o) => o.label);
    const pick = await render(CUSTOMER, CUSTOMER.options[1]?.id, true, {
      glyphs: false,
      scale: true,
    });
    const ticks = pick.control()?.querySelectorAll('app-scale-ticks i');
    expect([
      ticks?.length,
      pick.control()?.querySelectorAll('app-scale-ticks i.on').length,
    ]).toEqual([levels.length, 2]);
    expect(text(pick.control()?.querySelector('app-scale-ticks .word.shown'))).toBe('Contoso Ltd');
    expect(nameOf(pick.control())).toBe('Customer: Contoso Ltd');
    pick.control()?.click();
    await pick.settle();
    expect(options()).toEqual(['Northwind', 'Contoso Ltd', 'Tailspin', 'Clear']);
    TestBed.resetTestingModule();
    const read = await render(CUSTOMER, CUSTOMER.options[2]?.id, false, {
      glyphs: false,
      scale: true,
    });
    expect(read.el.querySelectorAll('app-scale-ticks i.on').length).toBe(3);
    TestBed.resetTestingModule();
    const empty = await render(CUSTOMER, null, true, { glyphs: false, scale: true });
    expect(empty.el.querySelector('app-scale-ticks')).toBeNull();
    TestBed.resetTestingModule();
    const plain = await render(CUSTOMER, CUSTOMER.options[1]?.id, true, { glyphs: false });
    expect(plain.el.querySelector('app-scale-ticks')).toBeNull();
  });

  // Ideas review 4: an idea's Details draw an option as its word alone, a multi-select as its words joined (ideas design, the template's fields: "the word", "the words joined").
  it('draws options without their glyphs, and a multi-select’s options as words joined, when told to', async () => {
    const pick = await render(CUSTOMER, CUSTOMER.options[0]?.id, true, { glyphs: false });
    expect(pick.el.querySelector('app-status-glyph')).toBeNull();
    expect(text(pick.control()?.querySelector('.option'))).toBe('Northwind');
    pick.control()?.click();
    await pick.settle();
    expect(options()).toEqual(['Northwind', 'Contoso Ltd', 'Tailspin', 'Clear']);
    expect(document.querySelectorAll('[role="listbox"] app-status-glyph').length).toBe(0);
    TestBed.resetTestingModule();
    const both = [PLATFORMS.options[0]!.id, PLATFORMS.options[2]!.id];
    for (const canEdit of [true, false]) {
      const multi = await render(PLATFORMS, both, canEdit, { glyphs: false });
      expect(multi.el.querySelector('app-status-glyph, app-chip')).toBeNull();
      expect(text(multi.el.querySelector('app-custom-field-property .text'))).toBe('iOS, Web');
      TestBed.resetTestingModule();
    }
    const menu = await render(PLATFORMS, both, true, { glyphs: false });
    menu.control()?.click();
    await menu.settle();
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    expect(document.querySelectorAll('[role="menu"] app-status-glyph').length).toBe(0);
    TestBed.resetTestingModule();
    const read = await render(CUSTOMER, CUSTOMER.options[0]?.id, false, { glyphs: false });
    expect(read.el.querySelector('app-status-glyph')).toBeNull();
    expect(text(read.el.querySelector('app-custom-field-property'))).toBe('Northwind');
  });

  // Ideas review 4: quiet when empty, the row draws no chevron or pen at rest either, only on hover or focus (ideas design, "Details": "Empty ones read nothing at rest").
  it('hides an empty quiet row’s chevron and pen at rest with "Set", by opacity alone, and keeps a set row’s', async () => {
    for (const field of [CUSTOMER, PLATFORMS, RELEASE_NOTE, DUE]) {
      const { el } = await render(field, null, true, { quiet: true });
      const part = el.querySelector('app-custom-field-property')!;
      const icon = el.querySelector('app-custom-field-property .wl-prop app-icon')!;
      expect([field.name, part.classList.contains('empty'), declared(part, '--prop-mark')]).toEqual(
        [field.name, true, '0'],
      );
      expect(declared(icon, 'opacity')).toContain('var(--prop-mark');
      expect(declared(el.querySelector('app-custom-field-property .none')!, 'opacity')).toContain(
        'var(--prop-mark',
      );
      TestBed.resetTestingModule();
    }
    const set = await render(CUSTOMER, CUSTOMER.options[0]?.id, true, { quiet: true });
    expect(declared(set.el.querySelector('app-custom-field-property')!, '--prop-mark')).toBe('');
    TestBed.resetTestingModule();
    const loud = await render(CUSTOMER, null);
    expect(declared(loud.el.querySelector('app-custom-field-property')!, '--prop-mark')).toBe('');
  });
});
