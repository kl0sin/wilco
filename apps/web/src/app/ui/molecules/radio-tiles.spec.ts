import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { declared } from '../atoms/testing';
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

  it('says its error under the group, describes the fieldset by it and marks it invalid, without a live region', async () => {
    const fixture = TestBed.createComponent(Errored);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const fieldset = el.querySelector('fieldset') as HTMLFieldSetElement;
    expect([
      fieldset.getAttribute('aria-describedby'),
      fieldset.getAttribute('aria-invalid'),
    ]).toEqual([null, null]);
    fixture.componentInstance.error.set('Choose a resolution.');
    await fixture.whenStable();
    const said = el.querySelector(`[id="${fieldset.getAttribute('aria-describedby')}"]`);
    expect([
      said?.textContent?.trim(),
      said?.classList.contains('wl-error'),
      said?.closest('fieldset') === fieldset,
      fieldset.getAttribute('aria-invalid'),
      el.querySelector('[aria-live]'),
    ]).toEqual(['Choose a resolution.', true, true, 'true', null]);
  });
  it('puts focus on the checked radio, or on the first when none is checked', async () => {
    const fixture = TestBed.createComponent(Errored);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const radios = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    fixture.componentInstance.tiles().focus();
    await fixture.whenStable();
    const first = document.activeElement;
    radios[1]?.click();
    (document.activeElement as HTMLElement | null)?.blur();
    fixture.componentInstance.tiles().focus();
    await fixture.whenStable();
    expect([first, document.activeElement]).toEqual([radios[0], radios[1]]);
  });
  it('leaves a tile without a body undescribed', async () => {
    const fixture = TestBed.createComponent(Errored);
    await fixture.whenStable();
    const radio = (fixture.nativeElement as HTMLElement).querySelector('input[type="radio"]');
    expect(radio?.getAttribute('aria-describedby')).toBeNull();
  });
  it('leaves a tile undescribed whose body is only a block that shows nothing', async () => {
    const fixture = TestBed.createComponent(Conditional);
    await fixture.whenStable();
    const radios = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('input[type="radio"]'),
    ];
    expect(radios.map((radio) => radio.getAttribute('aria-describedby') !== null)).toEqual([
      false,
      true,
    ]);
  });
  it('says the choice is required on every radio when the group is required, and nothing otherwise', async () => {
    const fixture = TestBed.createComponent(Errored);
    await fixture.whenStable();
    const radios = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>(
        'input[type="radio"]',
      ),
    ];
    const before = radios().map((radio) => radio.required);
    fixture.componentInstance.required.set(true);
    await fixture.whenStable();
    expect([before, radios().map((radio) => radio.required)]).toEqual([
      [false, false],
      [true, true],
    ]);
  });
  it('breaks a long heading anywhere, with the dot on its first line', async () => {
    const fixture = TestBed.createComponent(Errored);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const heading = el.querySelector('.heading')!;
    const name = heading.lastElementChild!;
    const dot = heading.querySelector('.wl-radio')!.parentElement!;
    expect([
      name.textContent,
      declared(name, 'overflow-wrap'),
      declared(name, 'min-inline-size'),
      declared(heading, 'align-items'),
      declared(dot, 'block-size'),
    ]).toEqual(['Done', 'anywhere', '0px', 'flex-start', 'var(--radio-tile-heading-line)']);
  });
});

@Component({
  imports: [RadioTiles, RadioTile],
  template: `
    <app-radio-tiles [legend]="text.legend" [(value)]="value">
      <app-radio-tile value="a" [heading]="text.a"><i lead></i></app-radio-tile>
    </app-radio-tiles>
  `,
})
class Led {
  readonly value = signal('');
  protected readonly text = { legend: 'Product', a: 'Dispatch' };
}

describe('RadioTile’s lead and the columns', () => {
  it('puts a projected lead between the dot and the heading, and draws two across unless told', async () => {
    const fixture = TestBed.createComponent(Led);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const heading = el.querySelector('.heading')!;
    expect([...heading.children].map((child) => child.className || child.tagName)).toEqual([
      'dot',
      'I',
      'name',
    ]);
    expect(el.querySelector('.body')?.textContent?.trim()).toBe('');
    expect(declared(el.querySelector('.tiles')!, 'grid-template-columns')).toBe(
      'var(--radio-tiles-columns, repeat(2, minmax(0, 1fr)))',
    );
  });
});

@Component({
  imports: [RadioTiles, RadioTile],
  template: `
    <app-radio-tiles [legend]="text.legend" [(value)]="value">
      <app-radio-tile value="a" [heading]="text.a">
        @if (shown()) {
          {{ text.body }}
        }
      </app-radio-tile>
      <app-radio-tile value="b" [heading]="text.b">{{ text.body }}</app-radio-tile>
    </app-radio-tiles>
  `,
})
class Conditional {
  readonly value = signal('');
  readonly shown = signal(false);
  protected readonly text = { legend: 'Choice', a: 'A', b: 'B', body: 'Said under it.' };
}

@Component({
  imports: [RadioTiles, RadioTile],
  template: `
    <app-radio-tiles
      [legend]="text.legend"
      [(value)]="value"
      [error]="error()"
      [required]="required()"
    >
      <app-radio-tile value="Done" [heading]="text.done" />
      <app-radio-tile value="Duplicate" [heading]="text.duplicate" />
    </app-radio-tiles>
  `,
})
class Errored {
  readonly value = signal('');
  readonly error = signal<string | null>(null);
  readonly required = signal(false);
  readonly tiles = viewChild.required(RadioTiles);
  protected readonly text = { legend: 'Resolution', done: 'Done', duplicate: 'Duplicate' };
}
