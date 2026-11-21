import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RadioDirective } from './radio';

@Component({
  imports: [RadioDirective],
  template: `
    <label
      ><input type="radio" name="g" appRadio [checked]="!only()" (change)="only.set(false)" /><span
        i18n
        >All projects I can see</span
      ></label
    >
    <label
      ><input type="radio" name="g" appRadio [checked]="only()" (change)="only.set(true)" /><span
        i18n
        >Only these</span
      ></label
    >
    <label><input type="radio" name="h" /><span i18n>Plain</span></label>
  `,
})
class Host {
  readonly only = signal(false);
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const radios = [...el.querySelectorAll<HTMLInputElement>('input')];
  return { fixture, radios };
}

describe('RadioDirective', () => {
  it('stays a native radio named by its label, its group the browser’s', async () => {
    const { fixture, radios } = await render();
    const [all, only] = radios;
    expect([all?.type, all?.labels?.[0]?.textContent?.trim(), all?.checked]).toEqual([
      'radio',
      'All projects I can see',
      true,
    ]);
    only?.click();
    await fixture.whenStable();
    expect([all?.checked, only?.checked, fixture.componentInstance.only()]).toEqual([
      false,
      true,
      true,
    ]);
  });

  it('draws the system dot on the radio it is on only', async () => {
    const { radios } = await render();
    expect(radios.map((radio) => radio.classList.contains('wl-radio'))).toEqual([
      true,
      true,
      false,
    ]);
  });
});
