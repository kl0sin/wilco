import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CheckboxDirective } from './checkbox';

@Component({
  imports: [CheckboxDirective],
  template: `
    <label
      ><input
        type="checkbox"
        appCheckbox
        [checked]="fleet()"
        [unavailable]="held()"
        (change)="toggle($event)"
      /><span i18n>Fleet&ngsp;</span><span i18n>FLT</span></label
    >
    <label><input type="checkbox" appCheckbox disabled checked /><span i18n>Platform</span></label>
    <label><input type="checkbox" /><span i18n>Plain</span></label>
  `,
})
class Host {
  readonly fleet = signal(false);
  readonly held = signal(false);
  protected toggle(event: Event): void {
    this.fleet.set((event.target as HTMLInputElement).checked);
  }
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const boxes = [...el.querySelectorAll<HTMLInputElement>('input')];
  /** The accessible name a native checkbox gets from the label around it. */
  const name = (box: HTMLInputElement | undefined) =>
    box?.labels?.[0]?.textContent?.replace(/\s+/g, ' ').trim();
  return { fixture, el, boxes, name };
}

describe('CheckboxDirective', () => {
  it('keeps its state, its focus and swallows clicks while unavailable', async () => {
    const { fixture, boxes } = await render();
    const [fleet] = boxes;
    fixture.componentInstance.held.set(true);
    await fixture.whenStable();
    fleet?.focus();
    fleet?.click();
    await fixture.whenStable();
    expect([fleet?.checked, fixture.componentInstance.fleet()]).toEqual([false, false]);
    expect(fleet?.getAttribute('aria-disabled')).toBe('true');
    expect(fleet?.disabled).toBe(false);
    expect(document.activeElement).toBe(fleet);
  });

  it('stays a native checkbox named by its label', async () => {
    const { fixture, boxes, name } = await render();
    const [fleet, platform] = boxes;
    expect([fleet?.type, name(fleet), fleet?.checked]).toEqual(['checkbox', 'Fleet FLT', false]);
    // Space on a native checkbox clicks it; the click toggles it and fires change.
    fleet?.click();
    await fixture.whenStable();
    expect([fleet?.checked, fixture.componentInstance.fleet()]).toEqual([true, true]);
    fixture.componentInstance.fleet.set(false);
    await fixture.whenStable();
    expect(fleet?.checked).toBe(false);
    // Checked and disabled come from the template, untouched.
    expect([platform?.checked, platform?.disabled, name(platform)]).toEqual([
      true,
      true,
      'Platform',
    ]);
  });

  it('draws itself with the system look on the checkbox it is on only', async () => {
    const { boxes } = await render();
    expect(boxes.map((box) => box.classList.contains('wl-checkbox'))).toEqual([true, true, false]);
  });
});

@Component({
  imports: [CheckboxDirective],
  template: `<label
      ><input type="checkbox" appCheckbox [describedBy]="described()" /><span i18n>Bug</span></label
    >
    <p id="types-error" i18n>Choose at least one type.</p>`,
})
class DescribedHost {
  readonly described = signal<string | null>(null);
}

describe('CheckboxDirective describedBy', () => {
  it('is described by the words it is given, and by nothing without them', async () => {
    const fixture = TestBed.createComponent(DescribedHost);
    await fixture.whenStable();
    const box = (fixture.nativeElement as HTMLElement).querySelector('input');
    expect(box?.hasAttribute('aria-describedby')).toBe(false);
    fixture.componentInstance.described.set('types-error');
    await fixture.whenStable();
    expect(box?.getAttribute('aria-describedby')).toBe('types-error');
  });
});
