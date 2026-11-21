import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FIELD_CONTEXT, type FieldContext } from './field-context';
import { InputDirective } from './input';

@Component({
  imports: [InputDirective],
  template: `
    <input appInput id="plain" />
    <input appInput shape="pill" id="pill" />
    <input appInput mono id="mono" />
    <textarea appInput id="area"></textarea>
    <!-- No field around it: its own id and aria stay as written. -->
    <input
      appInput
      id="own"
      aria-label="Labels"
      i18n-aria-label
      [attr.aria-describedby]="'labels-said'"
      [attr.aria-invalid]="invalid() ? 'true' : null"
      [value]="value()"
      (input)="typed = $any($event.target).value"
    />
  `,
})
class Bare {
  readonly invalid = signal(false);
  readonly value = signal('auth, tablet');
  typed = '';
}

const context = {
  id: 'wl-field-test',
  labelId: 'wl-field-test-label',
  describedBy: signal<string | null>(null),
  invalid: signal(false),
  required: signal(true),
};

@Component({
  imports: [InputDirective],
  providers: [{ provide: FIELD_CONTEXT, useValue: context satisfies FieldContext }],
  template: `<input appInput id="ignored" /><textarea appInput></textarea>`,
})
class InField {}

describe('InputDirective', () => {
  afterEach(() => {
    context.describedBy.set(null);
    context.invalid.set(false);
    context.required.set(true);
  });

  it('is the 40 px field unless told to be the pill, and mono on request, on an input or a textarea', async () => {
    const fixture = TestBed.createComponent(Bare);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const classes = (id: string) => [...(el.querySelector(`#${id}`)?.classList ?? [])].sort();
    expect(['plain', 'pill', 'mono', 'area'].map(classes)).toEqual([
      ['wl-input'],
      ['wl-input', 'wl-input--pill'],
      ['wl-input', 'wl-input--mono'],
      ['wl-input'],
    ]);
  });

  it('leaves the id and aria of an input outside a field alone, and stays a native input', async () => {
    const fixture = TestBed.createComponent(Bare);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const own = el.querySelector('#own') as HTMLInputElement;
    const attrs = () =>
      ['id', 'aria-describedby', 'aria-invalid', 'required'].map((name) => own.getAttribute(name));
    expect([attrs(), own.value]).toEqual([['own', 'labels-said', null, null], 'auth, tablet']);
    fixture.componentInstance.invalid.set(true);
    await fixture.whenStable();
    expect(attrs()).toEqual(['own', 'labels-said', 'true', null]);
    own.value = 'auth';
    own.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.typed).toBe('auth');
  });

  it('takes its id, description, invalid state and required from the field around it', async () => {
    const fixture = TestBed.createComponent(InField);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('input') as HTMLInputElement;
    const attrs = () =>
      ['id', 'aria-describedby', 'aria-invalid'].map((name) => input.getAttribute(name));
    expect([attrs(), input.required]).toEqual([['wl-field-test', null, null], true]);
    context.describedBy.set('wl-field-test-hint wl-field-test-error');
    context.invalid.set(true);
    context.required.set(false);
    await fixture.whenStable();
    expect([attrs(), input.required]).toEqual([
      ['wl-field-test', 'wl-field-test-hint wl-field-test-error', 'true'],
      false,
    ]);
    context.describedBy.set(null);
    context.invalid.set(false);
    await fixture.whenStable();
    expect(attrs()).toEqual(['wl-field-test', null, null]);
    expect(el.querySelector('textarea')?.getAttribute('id')).toBe('wl-field-test');
  });
});
