import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Chip, type ChipTone } from './chip';
import { declared } from './testing';

@Component({
  imports: [Chip],
  template: `<app-chip [tone]="tone()"
    ><b>3</b>&nbsp;<ng-container i18n>assigned to you</ng-container></app-chip
  >`,
})
class Host {
  readonly tone = signal<ChipTone>('count');
}

describe('Chip', () => {
  it('is plain text, the whole sentence, in each tone', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const chip = (fixture.nativeElement as HTMLElement).querySelector('app-chip');
    const seen: (string | null | undefined)[][] = [];
    for (const tone of ['neutral', 'warn', 'count', 'role', 'quiet'] as const) {
      fixture.componentInstance.tone.set(tone);
      await fixture.whenStable();
      seen.push([chip?.getAttribute('data-tone'), chip?.getAttribute('role')]);
    }
    expect(seen).toEqual([
      ['neutral', null],
      ['warn', null],
      ['count', null],
      ['role', null],
      ['quiet', null],
    ]);
    expect(chip?.textContent?.replace(/\s+/g, ' ').trim()).toBe('3 assigned to you');
  });

  it('draws the danger tone in the danger tint with no ring, 7 px before its glyph, and darkens it on hover only where there is hover (links design, "The blocked chip")', async () => {
    @Component({
      imports: [Chip],
      template: `<app-chip tone="danger" i18n>Blocked by</app-chip>`,
    })
    class Danger {}
    const fixture = TestBed.createComponent(Danger);
    await fixture.whenStable();
    const chip = (fixture.nativeElement as HTMLElement).querySelector('app-chip') as HTMLElement;
    expect([
      chip.getAttribute('data-tone'),
      declared(chip, 'background'),
      declared(chip, 'color').split(' | ').at(-1),
      declared(chip, 'box-shadow').split(' | ').at(-1),
      declared(chip, 'padding-inline-start'),
      declared(chip, '--chip-glyph-pad'),
    ]).toEqual([
      'danger',
      'var(--chip-danger-bg)',
      'var(--chip-danger-text)',
      'none',
      'var(--chip-glyph-pad)',
      '7px',
    ]);
    // The hover's filter differs by theme, so it is a token; jsdom matches no :hover, so the rule is read from the sheet.
    const hover = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule)
      .filter((rule) => rule.conditionText.includes('hover: hover'))
      .flatMap((rule) => [...rule.cssRules] as CSSStyleRule[])
      .filter(
        (rule) => rule.selectorText.includes('danger') && rule.selectorText.includes(':hover'),
      )
      .map((rule) => rule.style.getPropertyValue('filter'));
    expect(hover).toEqual(['var(--chip-danger-hover)']);
  });

  it('is neutral unless told otherwise', async () => {
    const fixture = TestBed.createComponent(Chip);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).getAttribute('data-tone')).toBe('neutral');
  });

  it('draws a label value whole in its text, capped at its cell, and ends it in an ellipsis itself', async () => {
    @Component({
      imports: [Chip],
      template: `<app-chip tone="label">{{ text }}</app-chip
        ><app-chip tone="role" i18n>Owner</app-chip>`,
    })
    class Label {
      protected readonly text = 'periodic tachograph inspection and tractor licence';
    }
    const fixture = TestBed.createComponent(Label);
    await fixture.whenStable();
    const [chip, role] = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('app-chip'),
    ] as HTMLElement[];
    const text = (host: HTMLElement | undefined) => getComputedStyle(host!.firstElementChild!);
    expect([
      chip?.getAttribute('data-tone'),
      chip?.textContent,
      getComputedStyle(chip!).getPropertyValue('max-inline-size'),
      text(chip).textOverflow,
      text(chip).overflow,
      text(role).display,
    ]).toEqual([
      'label',
      'periodic tachograph inspection and tractor licence',
      '100%',
      'ellipsis',
      'hidden',
      'contents',
    ]);
  });
});
