import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FIELD_CONTEXT, type FieldContext } from './field-context';
import { PropertyDirective } from './property';

const describedBy = signal<string | null>(null);
const FIELD: FieldContext = {
  id: 'wl-field-test',
  labelId: 'wl-field-test-label',
  describedBy,
  invalid: signal(false),
  required: signal(false),
};

@Component({
  selector: 'app-in-field',
  imports: [PropertyDirective],
  providers: [{ provide: FIELD_CONTEXT, useValue: FIELD }],
  template: `<button type="button" appProperty aria-label="Platforms: iOS" i18n-aria-label i18n>
    iOS
  </button>`,
})
class InField {}

@Component({
  imports: [PropertyDirective, InField],
  template: `<button type="button" id="mine" appProperty [attr.aria-describedby]="'hint'" i18n>
      Due
    </button>
    <app-in-field />`,
})
class Host {}

describe('PropertyDirective', () => {
  it('draws the property look, and leaves what the page wrote alone outside a field', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const alone = (fixture.nativeElement as HTMLElement).querySelector('#mine');
    expect([alone?.classList.contains('wl-prop'), alone?.getAttribute('aria-describedby')]).toEqual(
      [true, 'hint'],
    );
  });

  it('takes the field’s id inside one and is described by what the field shows, only while it shows it', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('app-in-field button');
    const before = [button?.id, button?.hasAttribute('aria-describedby')];
    describedBy.set('wl-field-test-error');
    await fixture.whenStable();
    const during = button?.getAttribute('aria-describedby');
    describedBy.set(null);
    await fixture.whenStable();
    expect([before, during, button?.hasAttribute('aria-describedby')]).toEqual([
      ['wl-field-test', false],
      'wl-field-test-error',
      false,
    ]);
  });
});
