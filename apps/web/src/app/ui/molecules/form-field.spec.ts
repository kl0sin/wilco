import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from '../atoms/announce';
import { InputDirective } from '../atoms/input';
import { fakeClock } from '../atoms/testing';

/** What the app's polite live region says now: null before anything was said. */
const announced = () => document.getElementById('wl-announcer')?.textContent ?? null;
import { FormField } from './form-field';

@Component({
  imports: [FormField, InputDirective],
  template: `
    <fieldset>
      <legend i18n>Sign in</legend>
      <app-form-field label="Name" i18n-label [hint]="hint()" [error]="error()" #first>
        <input appInput name="first" />
      </app-form-field>
    </fieldset>
    <fieldset>
      <legend i18n>Invite</legend>
      <app-form-field label="Name" i18n-label>
        <input appInput name="second" />
      </app-form-field>
    </fieldset>
    <app-form-field label="Note" i18n-label optional>
      <textarea appInput name="note"></textarea>
    </app-form-field>
  `,
})
class Host {
  readonly hint = signal<string | undefined>(undefined);
  readonly error = signal<string | null>(null);
  readonly first = viewChild.required<FormField>('first');
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const control = (name: string) => el.querySelector(`[name="${name}"]`) as HTMLInputElement;
  /** What a screen reader gets: the name from the label, the description from the ids it points at. */
  const read = (name: string) => {
    const input = control(name);
    const ids = input.getAttribute('aria-describedby')?.split(' ') ?? [];
    return {
      name: input.labels?.[0]?.textContent?.replace(/\s+/g, ' ').trim(),
      description: ids.map(
        (id) => el.querySelector(`#${id}`)?.textContent?.trim() ?? `missing ${id}`,
      ),
      invalid: input.getAttribute('aria-invalid'),
      required: input.required,
    };
  };
  return { fixture, host: fixture.componentInstance, el, control, read };
}

describe('FormField', () => {
  it('names its control with the label, and describes nothing while there is nothing to say', async () => {
    const { read, control } = await render();
    expect(read('first')).toEqual({ name: 'Name', description: [], invalid: null, required: true });
    expect(control('first').hasAttribute('aria-describedby')).toBe(false);
  });

  it('describes the control with its hint, then its error, and marks it invalid', async () => {
    const { fixture, host, read } = await render();
    host.hint.set('2 to 10 capital letters and digits.');
    await fixture.whenStable();
    expect(read('first')).toMatchObject({
      description: ['2 to 10 capital letters and digits.'],
      invalid: null,
    });
    host.error.set('This key is already used by another project.');
    await fixture.whenStable();
    expect(read('first')).toMatchObject({
      description: [
        '2 to 10 capital letters and digits.',
        'This key is already used by another project.',
      ],
      invalid: 'true',
    });
    host.hint.set(undefined);
    await fixture.whenStable();
    expect(read('first').description).toEqual(['This key is already used by another project.']);
  });

  it('takes an empty error for no error', async () => {
    const { fixture, host, read, el } = await render();
    host.error.set('');
    await fixture.whenStable();
    expect([read('first').invalid, el.querySelectorAll('app-form-field p').length]).toEqual([
      null,
      0,
    ]);
  });

  it('says an error once, through the focused field: the error line is not a live region', async () => {
    const { fixture, host, el } = await render();
    host.error.set('Give the project a name of up to 100 characters.');
    await fixture.whenStable();
    const line = el.querySelector('app-form-field p');
    expect([line?.getAttribute('aria-live'), line?.getAttribute('role')]).toEqual([null, null]);
  });

  it('moves focus to its control', async () => {
    const { fixture, host, control } = await render();
    host.first().focus();
    await fixture.whenStable();
    expect(document.activeElement).toBe(control('first'));
  });

  it('moves focus only once the control is described by its error, so the error is read on arrival', async () => {
    const { fixture, host, control } = await render();
    const input = control('first');
    const seen: (string | null)[][] = [];
    input.addEventListener('focus', () =>
      seen.push([input.getAttribute('aria-describedby'), input.getAttribute('aria-invalid')]),
    );
    // What a form does on submit: set the error, then focus the field, in one go.
    host.error.set('Give the project a name of up to 100 characters.');
    host.first().focus();
    await fixture.whenStable();
    expect(seen).toEqual([[expect.stringMatching(/-error$/), 'true']]);
  });

  it('says the error politely when its control already has focus, since focus cannot move there again', async () => {
    const { fixture, host, control } = await render();
    const elapse = fakeClock(fixture);
    control('first').focus();
    host.error.set('Use 2 to 10 capital letters and digits, starting with a letter.');
    host.first().focus();
    await elapse(ANNOUNCE_DELAY_MS - 1);
    expect(announced() ?? '').toBe('');
    await elapse(1);
    expect(announced()).toBe('Use 2 to 10 capital letters and digits, starting with a letter.');
    // The same error again (Enter pressed twice): said again, the person asked again, so the region is emptied first.
    host.first().focus();
    await elapse(0);
    const between = announced();
    await elapse(ANNOUNCE_DELAY_MS);
    expect([between, announced()]).toEqual([
      '',
      'Use 2 to 10 capital letters and digits, starting with a letter.',
    ]);
  });

  it('says nothing when focus moves to the control: its description says it', async () => {
    const { fixture, host, control } = await render();
    const elapse = fakeClock(fixture);
    host.error.set('Give the project a name of up to 100 characters.');
    host.first().focus();
    await elapse(ANNOUNCE_DELAY_MS);
    expect([document.activeElement === control('first'), announced()]).toEqual([true, null]);
  });

  it('does nothing when the field is gone before it could focus (the page moved on)', async () => {
    const { fixture, host } = await render();
    fakeClock(fixture);
    const before = document.activeElement;
    host.error.set('Give the project a name of up to 100 characters.');
    host.first().focus();
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(ANNOUNCE_DELAY_MS);
    expect([document.activeElement, announced()]).toEqual([before, null]);
  });

  it('gives two fields with the same label their own ids', async () => {
    const { read, control } = await render();
    expect(control('first').id).not.toBe(control('second').id);
    expect(control('first').id).toMatch(/^wl-field-\d+$/);
    expect([read('first').name, read('second').name]).toEqual(['Name', 'Name']);
    expect(control('second').labels?.[0]?.htmlFor).toBe(control('second').id);
    // The label has its own id, for a control that is named by aria-labelledby (a select names itself by the label and its value).
    expect(control('second').labels?.[0]?.id).toBe(`${control('second').id}-label`);
  });

  it('says a field is optional in its name, and does not require it', async () => {
    const { read } = await render();
    expect(read('note')).toEqual({
      name: 'Note (optional)',
      description: [],
      invalid: null,
      required: false,
    });
  });

  it('counts at the end of its hint line and in the description, and does not require a read-only value', async () => {
    @Component({
      imports: [FormField, InputDirective],
      template: `
        <app-form-field
          label="Description"
          i18n-label
          hint="Shown under the name on the project list."
          i18n-hint
          [counter]="count()"
          optional
        >
          <textarea appInput name="description"></textarea>
        </app-form-field>
        <app-form-field label="Key" i18n-label hint="Keys cannot change yet." i18n-hint readonly>
          <input appInput name="key" readonly value="FLT" />
        </app-form-field>
      `,
    })
    class Counted {
      readonly count = signal<string | null>('38 of 200');
    }
    const fixture = TestBed.createComponent(Counted);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const described = (name: string) =>
      (el.querySelector(`[name="${name}"]`)?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent?.trim());
    expect(described('description')).toEqual([
      'Shown under the name on the project list.',
      '38 of 200',
    ]);
    fixture.componentInstance.count.set(null);
    await fixture.whenStable();
    expect(described('description')).toEqual(['Shown under the name on the project list.']);
    const key = el.querySelector<HTMLInputElement>('[name="key"]');
    expect([key?.required, described('key')]).toEqual([false, ['Keys cannot change yet.']]);
  });

  it('hides its label visually and keeps it as the control’s name', async () => {
    @Component({
      imports: [FormField, InputDirective],
      template: `<app-form-field label="Labels" i18n-label hideLabel
        ><input appInput name="labels"
      /></app-form-field>`,
    })
    class Hidden {}
    const fixture = TestBed.createComponent(Hidden);
    await fixture.whenStable();
    const input = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
    const label = input.labels?.[0];
    expect([label?.textContent?.trim(), label?.classList.contains('tw:sr-only')]).toEqual([
      'Labels',
      true,
    ]);
  });

  it('keeps "(optional)" out of a hidden label: drawn nowhere, so not in the name, and still not required', async () => {
    @Component({
      imports: [FormField, InputDirective],
      template: `<app-form-field label="Labels" i18n-label hideLabel optional
        ><input appInput name="labels"
      /></app-form-field>`,
    })
    class HiddenOptional {}
    const fixture = TestBed.createComponent(HiddenOptional);
    await fixture.whenStable();
    const input = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
    expect([input.labels?.[0]?.textContent?.trim(), input.required]).toEqual(['Labels', false]);
  });

  it('puts the warning sign before its error when asked (a rail row, settings-issue-fields frame 06), and only then', async () => {
    @Component({
      imports: [FormField, InputDirective],
      template: `<app-form-field label="Due" i18n-label errorSign [error]="error"
          ><input appInput name="due" /></app-form-field
        ><app-form-field label="Title" i18n-label [error]="error"
          ><input appInput name="title"
        /></app-form-field>`,
    })
    class Signed {
      protected readonly error = 'Enter a date, like 12 Dec 2026.';
    }
    const fixture = TestBed.createComponent(Signed);
    await fixture.whenStable();
    const lines = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.wl-error')];
    expect(
      lines.map((line) => [line.textContent?.trim(), !!line.querySelector('app-icon')]),
    ).toEqual([
      ['Enter a date, like 12 Dec 2026.', true],
      ['Enter a date, like 12 Dec 2026.', false],
    ]);
  });
});
