import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { WidthGrip } from './width-grip';

@Component({
  imports: [WidthGrip],
  template: `<app-width-grip
    aria-label="Width of the Done column"
    i18n-aria-label
    [value]="width()"
    [min]="320"
    [max]="560"
    (wanted)="width.set($event)"
    (settled)="kept.push(width())"
  />`,
})
class Host {
  readonly width = signal(400);
  readonly kept: number[] = [];
}

describe('WidthGrip', () => {
  it('is a vertical separator with its value and limits that asks for the width the pointer and the keys give, kept once each is done', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const grip = (fixture.nativeElement as HTMLElement).querySelector('app-width-grip')!;
    const at = ['role', 'aria-orientation', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow'].map(
      (name) => grip.getAttribute(name),
    );
    const pointer = (type: string, clientX: number) =>
      grip.dispatchEvent(new MouseEvent(type, { clientX, button: 0, bubbles: true }));
    // The edge follows the pointer from where it was taken: 100 to the left is 100 wider.
    pointer('pointerdown', 900);
    pointer('pointermove', 850);
    pointer('pointermove', 800);
    await fixture.whenStable();
    const dragged = [host.width(), grip.classList.contains('drag'), [...host.kept]];
    pointer('pointerup', 800);
    await fixture.whenStable();
    const keys = [];
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowRight', 'Home', 'End']) {
      grip.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await fixture.whenStable();
      keys.push(host.width());
    }
    expect([at, (grip as HTMLElement).tabIndex, dragged, keys, host.kept]).toEqual([
      ['separator', 'vertical', '320', '560', '400'],
      0,
      [500, true, []],
      [516, 500, 484, 320, 560],
      [500, 516, 500, 484, 320, 560],
    ]);
  });

  it('goes a step from the last one for keys pressed faster than the page draws, never past its limits', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const grip = (fixture.nativeElement as HTMLElement).querySelector('app-width-grip')!;
    const press = (key: string, times: number) => {
      for (let i = 0; i < times; i++)
        grip.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    };
    press('ArrowLeft', 2);
    const two = host.width();
    press('ArrowLeft', 20);
    const most = host.width();
    press('ArrowRight', 1);
    expect([two, most, host.width()]).toEqual([432, 560, 544]);
  });
});
