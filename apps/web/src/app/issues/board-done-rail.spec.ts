import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BoardDoneRail, readDoneChoice, startsFolded, storeDoneFolded } from './board-done-rail';

@Component({
  imports: [BoardDoneRail],
  template: `<app-board-done-rail [folded]="folded()" (fold)="folded.set($event)"
    ><p i18n>Done issues</p></app-board-done-rail
  >`,
})
class Host {
  readonly folded = signal(false);
}

describe('BoardDoneRail', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('keeps the focus on the toggle when the Done column folds and opens again', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const fold = el.querySelector<HTMLButtonElement>('.fold') as HTMLButtonElement;
    fold.focus();
    fold.click();
    await fixture.whenStable();
    const rail = el.querySelector<HTMLButtonElement>('.rail');
    expect(rail?.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(rail);
    rail?.click();
    await fixture.whenStable();
    expect(el.querySelector('p')).not.toBeNull();
    expect(document.activeElement).toBe(el.querySelector('.fold'));
    el.remove();
  });

  it('starts folded on a narrow board unless the person chose, and remembers both choices', () => {
    expect(readDoneChoice()).toBeNull();
    expect(startsFolded(null, false)).toBe(true);
    expect(startsFolded(null, true)).toBe(false);
    storeDoneFolded(false);
    expect(readDoneChoice()).toBe('open');
    expect(startsFolded(readDoneChoice(), false)).toBe(false);
    storeDoneFolded(true);
    expect(readDoneChoice()).toBe('folded');
    expect(startsFolded(readDoneChoice(), true)).toBe(true);
  });

  it('takes blocked storage for no choice', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readDoneChoice()).toBeNull();
  });
});
