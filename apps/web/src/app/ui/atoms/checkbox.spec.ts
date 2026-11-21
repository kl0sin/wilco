import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CheckboxDirective } from './checkbox';

@Component({
  imports: [CheckboxDirective],
  template: `
    <label
      ><input type="checkbox" appCheckbox [checked]="fleet()" (change)="toggle($event)" /><span i18n
        >Fleet&ngsp;</span
      ><span i18n>FLT</span></label
    >
    <label><input type="checkbox" appCheckbox disabled checked /><span i18n>Platform</span></label>
    <label><input type="checkbox" /><span i18n>Plain</span></label>
  `,
})
class Host {
  readonly fleet = signal(false);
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
