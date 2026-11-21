import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Chip, type ChipTone } from './chip';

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
    for (const tone of ['neutral', 'warn', 'count', 'role'] as const) {
      fixture.componentInstance.tone.set(tone);
      await fixture.whenStable();
      seen.push([chip?.getAttribute('data-tone'), chip?.getAttribute('role')]);
    }
    expect(seen).toEqual([
      ['neutral', null],
      ['warn', null],
      ['count', null],
      ['role', null],
    ]);
    expect(chip?.textContent?.replace(/\s+/g, ' ').trim()).toBe('3 assigned to you');
  });

  it('is neutral unless told otherwise', async () => {
    const fixture = TestBed.createComponent(Chip);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).getAttribute('data-tone')).toBe('neutral');
  });
});
