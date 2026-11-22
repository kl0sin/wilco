import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormField } from '../molecules/form-field';
import { Switch } from './switch';

@Component({
  imports: [Switch, FormField],
  template: `
    <span id="customer-required" i18n>Customer required</span>
    <span id="required-why" i18n>Asked when someone clears it.</span>
    <app-switch
      labelledBy="customer-required"
      [describedBy]="'required-why'"
      [checked]="on()"
      [busy]="busy()"
      (toggled)="asked.push($event)"
    />
    <app-form-field label="Required" i18n-label hint="A checkbox is never required." i18n-hint>
      <app-switch [disabled]="true" />
    </app-form-field>
  `,
})
class Host {
  readonly on = signal(false);
  readonly busy = signal(false);
  readonly asked: boolean[] = [];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [named, inField] = [...el.querySelectorAll<HTMLButtonElement>('button')];
  const name = (button: HTMLButtonElement | undefined) =>
    button?.getAttribute('aria-labelledby')
      ? document.getElementById(button.getAttribute('aria-labelledby') ?? '')?.textContent?.trim()
      : button?.labels?.[0]?.textContent?.trim();
  return { fixture, el, named, inField, name, host: fixture.componentInstance };
}

const key = (button: HTMLButtonElement | undefined, which: string) => {
  // A native button clicks itself on Space and Enter; jsdom does not, so the spec does what the browser does.
  button?.dispatchEvent(new KeyboardEvent('keydown', { key: which, bubbles: true }));
  button?.click();
};

describe('Switch', () => {
  it('is described by the words its page names outside a form field', async () => {
    const { named } = await render();
    expect(
      document.getElementById(named?.getAttribute('aria-describedby') ?? '')?.textContent?.trim(),
    ).toBe('Asked when someone clears it.');
  });

  it('is a switch named by its label, with aria-checked', async () => {
    const { fixture, named, inField, name, host } = await render();
    expect([named?.getAttribute('role'), named?.type, name(named)]).toEqual([
      'switch',
      'button',
      'Customer required',
    ]);
    expect(named?.getAttribute('aria-checked')).toBe('false');
    host.on.set(true);
    await fixture.whenStable();
    expect(named?.getAttribute('aria-checked')).toBe('true');
    // In a form field the label names it and the hint describes it: the reason it is disabled.
    expect(name(inField)).toBe('Required');
    const described = inField?.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(described)?.textContent?.trim()).toBe(
      'A checkbox is never required.',
    );
    // Disabled stays in the tab order, so its reason is heard; a press asks nothing.
    expect([inField?.disabled, inField?.getAttribute('aria-disabled')]).toEqual([false, 'true']);
  });

  it('asks for the other state on click, Space and Enter, and does not change itself', async () => {
    const { fixture, named, host } = await render();
    named?.click();
    key(named, ' ');
    key(named, 'Enter');
    await fixture.whenStable();
    expect(host.asked).toEqual([true, true, true]);
    expect(named?.getAttribute('aria-checked')).toBe('false');
    host.on.set(true);
    await fixture.whenStable();
    named?.click();
    expect(host.asked.at(-1)).toBe(false);
  });

  it('keeps its state, its focus and swallows clicks while busy', async () => {
    const { fixture, named, host } = await render();
    host.busy.set(true);
    await fixture.whenStable();
    named?.focus();
    named?.click();
    await fixture.whenStable();
    expect(host.asked).toEqual([]);
    expect([
      named?.getAttribute('aria-busy'),
      named?.getAttribute('aria-disabled'),
      named?.getAttribute('aria-checked'),
      document.activeElement === named,
    ]).toEqual(['true', 'true', 'false', true]);
    host.busy.set(false);
    await fixture.whenStable();
    named?.click();
    expect(host.asked).toEqual([true]);
  });

  it('shows its focus ring', async () => {
    const { named } = await render();
    // The global :focus-visible ring of base.css: the switch sets no outline of its own that would hide it.
    expect(named?.tagName).toBe('BUTTON');
    expect(named?.style.outline).toBe('');
  });
});
