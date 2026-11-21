import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RadioTile, RadioTiles } from './radio-tiles';

@Component({
  imports: [RadioTiles, RadioTile],
  template: `
    <app-radio-tiles [legend]="text.template" [(value)]="template">
      <app-radio-tile value="software" [heading]="text.software">{{
        text.softwareBody
      }}</app-radio-tile>
      <app-radio-tile value="simple" [heading]="text.simple">{{ text.simpleBody }}</app-radio-tile>
    </app-radio-tiles>
    <app-radio-tiles [legend]="text.other" [(value)]="other">
      <app-radio-tile value="software" [heading]="text.software">{{
        text.softwareBody
      }}</app-radio-tile>
    </app-radio-tiles>
  `,
})
class Host {
  readonly template = signal('software');
  readonly other = signal('software');
  protected readonly text = {
    template: 'Template',
    other: 'Another',
    software: 'Software team',
    softwareBody: 'Task, Bug and Epic.',
    simple: 'Simple',
    simpleBody: 'Tasks only.',
  };
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [first, second] = [...el.querySelectorAll('fieldset')];
  const radios = (fieldset: Element | undefined) => [
    ...(fieldset?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? []),
  ];
  const byId = (id: string | null) => el.querySelector(`[id="${id}"]`)?.textContent?.trim();
  return { fixture, el, first, second, radios, byId };
}

describe('RadioTiles', () => {
  it('is a fieldset with its legend, one native radio per tile, named by the title and described by the body', async () => {
    const { first, radios, byId } = await render();
    expect(first?.querySelector('legend')?.textContent?.trim()).toBe('Template');
    expect(
      radios(first).map((radio) => [
        radio.value,
        radio.checked,
        byId(radio.getAttribute('aria-labelledby')),
        byId(radio.getAttribute('aria-describedby')),
      ]),
    ).toEqual([
      ['software', true, 'Software team', 'Task, Bug and Epic.'],
      ['simple', false, 'Simple', 'Tasks only.'],
    ]);
  });
  it('makes the radio the browser checked the value', async () => {
    const { fixture, first, radios } = await render();
    radios(first)[1]?.click();
    await fixture.whenStable();
    expect([fixture.componentInstance.template(), radios(first).map((r) => r.checked)]).toEqual([
      'simple',
      [false, true],
    ]);
  });
  it('checks the tile the value names when the value changes from outside', async () => {
    const { fixture, first, radios } = await render();
    fixture.componentInstance.template.set('simple');
    await fixture.whenStable();
    expect(radios(first).map((radio) => radio.checked)).toEqual([false, true]);
  });
  it('gives two groups on one page their own names and ids, so arrow keys stay in each', async () => {
    const { first, second, radios } = await render();
    const [a, b] = [radios(first)[0], radios(second)[0]];
    expect(a?.name).not.toBe(b?.name);
    expect(a?.getAttribute('aria-labelledby')).not.toBe(b?.getAttribute('aria-labelledby'));
    expect(new Set(radios(first).map((radio) => radio.name)).size).toBe(1);
  });
});
