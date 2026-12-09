import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WilcoVersionStore } from '../session/wilco-version';
import { Icon } from '../ui/atoms/icon';

/** The update notice's line (update notice design, option B): while a newer release is out, one row above Help drawn as Help is (the same part, ink and hover; no orange, no badge, no motion), the arrow up and "wilco 0.1.2 is out", linking to the version section of the organisation's Settings. Folded, the arrow with its name as the tooltip. Only for Owners and Admins: the store asks nothing for a Member. The sidebar loads it with `@defer (on immediate)`, so the store and the contracts it parses with stay out of the initial bundle. */
@Component({
  selector: 'app-update-line',
  imports: [RouterLink, Icon],
  host: { style: 'display: contents' },
  template: `
    @if (label(); as label) {
      <a class="wl-nav-link" routerLink="/settings" [fragment]="'version'" [attr.data-tip]="label"
        ><span class="wl-box"><app-icon name="arrow-up" [size]="16" /></span
        ><span class="wl-nav-label">{{ label }}</span></a
      >
    }
  `,
})
export class UpdateLine {
  private readonly store = inject(WilcoVersionStore);
  protected readonly label = computed(() => {
    const newest = this.store.version()?.newest;
    return newest ? $localize`wilco ${newest.version}:version: is out` : null;
  });
}
