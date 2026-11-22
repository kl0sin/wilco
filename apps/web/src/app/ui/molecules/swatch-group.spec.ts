import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { STATUS_COLOURS_BY_CATEGORY, type StatusColour } from '@wilco/contracts';
import { STATUS_LOOK_NAMES } from '../atoms/status-glyph';
import { SwatchGroup, colourOptions } from './swatch-group';

@Component({
  imports: [SwatchGroup],
  template: `
    <app-swatch-group
      legend="Colour"
      i18n-legend
      [glyph]="'status'"
      [options]="options()"
      [value]="value()"
      [disabled]="disabled()"
      (chosen)="asked.push($event)"
    />
    <app-swatch-group
      legend="Colour of In QA"
      i18n-legend
      [glyph]="'status'"
      [options]="inProgress"
      value="st-inqa"
    />
  `,
})
class Host {
  readonly options = signal(colourOptions());
  readonly value = signal<StatusColour>('st-todo');
  readonly disabled = signal(false);
  readonly inProgress = colourOptions(STATUS_COLOURS_BY_CATEGORY.in_progress);
  readonly asked: StatusColour[] = [];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [group, other] = [...el.querySelectorAll('fieldset')];
  const radios = (of = group) => [...(of?.querySelectorAll<HTMLInputElement>('input') ?? [])];
  /** The accessible name of a native radio: the label around it. */
  const name = (radio: HTMLInputElement | undefined) =>
    radio?.labels?.[0]?.textContent?.replace(/\s+/g, ' ').trim();
  return { fixture, el, group, other, radios, name, host: fixture.componentInstance };
}

describe('SwatchGroup', () => {
  it('is one radio group named by its legend', async () => {
    const { group, other, radios } = await render();
    expect(group?.querySelector('legend')?.textContent?.trim()).toBe('Colour');
    const names = new Set(radios().map((radio) => radio.name));
    expect([radios().every((radio) => radio.type === 'radio'), names.size]).toEqual([true, 1]);
    // Two groups on a page never share a name, or one would uncheck the other.
    expect(radios(other)[0]?.name).not.toBe(radios()[0]?.name);
  });

  it('names every colour by its glyph and words', async () => {
    const { radios, name } = await render();
    expect(radios().map(name)).toEqual([
      'Grey dashed ring',
      'Red ring',
      'Amber',
      'Blue',
      'Pink',
      'Teal',
      'Green check',
      'Grey cross',
    ]);
    expect(Object.keys(STATUS_LOOK_NAMES)).toHaveLength(8);
    // Each swatch draws the status glyph of its token beside the words.
    expect(
      radios().map((radio) =>
        radio.closest('label')?.querySelector('[data-glyph]')?.getAttribute('data-glyph'),
      ),
    ).toEqual([
      'st-todo',
      'st-reopened',
      'st-progress',
      'st-review',
      'st-readyqa',
      'st-inqa',
      'st-done',
      'st-closed',
    ]);
  });

  it('offers only the colours it is given', async () => {
    const { other, radios, name } = await render();
    expect(radios(other).map(name)).toEqual(['Amber', 'Blue', 'Pink', 'Teal']);
  });

  it('moves and chooses with the arrow keys', async () => {
    const { fixture, radios, host } = await render();
    // Arrows on a native radio check the next one and fire change; jsdom does not move, so the spec does what the browser does.
    const red = radios()[1];
    if (red) red.checked = true;
    red?.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    expect(host.asked).toEqual(['st-reopened']);
  });

  it('draws the chosen one checked and ringed', async () => {
    const { fixture, radios, host } = await render();
    expect(radios().map((radio) => radio.checked)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(radios()[0]?.closest('label')?.classList.contains('chosen')).toBe(true);
    host.value.set('st-done');
    await fixture.whenStable();
    expect(radios()[6]?.checked).toBe(true);
    expect(radios()[0]?.closest('label')?.classList.contains('chosen')).toBe(false);
  });

  it('keeps the old colour checked when a choice is not taken up', async () => {
    const { fixture, radios, host } = await render();
    const blue = radios()[3];
    blue?.click();
    await fixture.whenStable();
    expect(host.asked).toEqual(['st-review']);
    // The page did not take it up (value unchanged): the stored colour stays checked.
    expect([radios()[0]?.checked, blue?.checked]).toEqual([true, false]);
  });

  it('is read-only when disabled', async () => {
    const { fixture, group, radios, host } = await render();
    host.disabled.set(true);
    await fixture.whenStable();
    expect(group?.disabled).toBe(true);
    radios()[2]?.click();
    await fixture.whenStable();
    expect(host.asked).toEqual([]);
  });

  it('draws type icons or nothing beside the words, for choices that are not colours', async () => {
    @Component({
      imports: [SwatchGroup],
      template: `
        <app-swatch-group
          legend="Icon"
          i18n-legend
          [glyph]="'type'"
          [options]="icons"
          value="bug"
        />
        <app-swatch-group legend="Level" i18n-legend [options]="levels" value="standard" />
      `,
    })
    class Choices {
      readonly icons = [
        { value: 'task', label: 'Task' },
        { value: 'bug', label: 'Bug' },
      ];
      readonly levels = [
        { value: 'standard', label: 'Standard' },
        { value: 'epic', label: 'Epic' },
      ];
    }
    const fixture = TestBed.createComponent(Choices);
    await fixture.whenStable();
    const [icons, levels] = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('fieldset'),
    ];
    expect(icons?.querySelectorAll('app-type-icon').length).toBe(2);
    expect(levels?.querySelectorAll('app-type-icon, app-status-glyph').length).toBe(0);
    expect(icons?.querySelectorAll('input')[1]?.checked).toBe(true);
  });

  it('draws the glyphs alone in the compact look, each still named by its look, the legend for screen readers and the chosen one with its check', async () => {
    @Component({
      imports: [SwatchGroup],
      template: `<app-swatch-group
        legend="Colour of Northwind"
        i18n-legend
        [glyph]="'status'"
        [options]="options"
        value="st-review"
        compact
      />`,
    })
    class Compact {
      readonly options = colourOptions();
    }
    const fixture = TestBed.createComponent(Compact);
    await fixture.whenStable();
    const group = (fixture.nativeElement as HTMLElement).querySelector('fieldset');
    const radios = [...(group?.querySelectorAll<HTMLInputElement>('input') ?? [])];
    expect(group?.querySelector('legend')?.classList.contains('tw:sr-only')).toBe(true);
    expect(radios.map((radio) => radio.labels?.[0]?.textContent?.trim())).toEqual(
      colourOptions().map((option) => option.label),
    );
    // The words stay for screen readers only; every swatch shows its glyph.
    const words = [...(group?.querySelectorAll('.words') ?? [])];
    expect(words.every((node) => node.classList.contains('tw:sr-only'))).toBe(true);
    expect(group?.querySelectorAll('app-status-glyph').length).toBe(8);
    // Four looks share one glyph: with the words hidden, the pointer's title names each by its look, never by colour alone.
    expect(
      [...(group?.querySelectorAll('label.swatch') ?? [])].map((label) =>
        label.getAttribute('title'),
      ),
    ).toEqual(colourOptions().map((option) => option.label));
    const chosen = group?.querySelector('label.chosen');
    expect([chosen?.querySelector('input')?.value, !!chosen?.querySelector('app-icon')]).toEqual([
      'st-review',
      true,
    ]);
  });
});
