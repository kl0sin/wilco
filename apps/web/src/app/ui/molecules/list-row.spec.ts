import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ListRow } from './list-row';

@Component({
  imports: [ListRow],
  template: `
    <div class="wl-list">
      <div class="wl-row">
        <a href="/projects/FLT" appListRow [details]="'flt-desc flt-mine'">{{ text.fleet }}</a><span
          id="flt-desc"
          >{{ text.app }}</span
        ><span id="flt-mine">{{ text.mine }}</span>
      </div>
      <div class="wl-row">
        <a href="/projects/DSK" appListRow>{{ text.desk }}</a>
      </div>
    </div>
  `,
})
class Host {
  protected readonly text = {
    fleet: 'Fleet',
    app: 'Field crew app',
    mine: '3 assigned to you',
    desk: 'Desk',
  };
}

describe('ListRow', () => {
  it('is the row link named by the name it shows and described by the rest of the row', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const [fleet, desk] = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')];
    // Named by its own text (WCAG 2.5.3, label in name), not by a reference.
    expect([fleet?.className, fleet?.textContent, fleet?.hasAttribute('aria-labelledby')]).toEqual([
      'wl-row-link',
      'Fleet',
      false,
    ]);
    expect(fleet?.getAttribute('aria-describedby')).toBe('flt-desc flt-mine');
    // Nothing to describe: no empty reference.
    expect(desk?.hasAttribute('aria-describedby')).toBe(false);
  });
});
