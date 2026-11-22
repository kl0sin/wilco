import { Component } from '@angular/core';
import { TypeIcon } from '../ui/atoms/type-icon';

/** Three type tiles, tilted a little, for the issues to come: the picture of an empty list (issue-list-c frames 04 and 05, backlog-c frames 03 and 04). Decorative: inside an aria-hidden box, so never said; its names are translated all the same. */
@Component({
  selector: 'app-type-tiles',
  imports: [TypeIcon],
  host: { 'aria-hidden': 'true' },
  template: `
    @for (type of types; track type.icon) {
      <span class="tile"><app-type-icon [icon]="type.icon" [name]="type.name" /></span>
    }
  `,
  styles: `
    :host {
      display: flex;
      gap: var(--space-8);
    }
    .tile {
      --art-tile: 38px;
      --art-tilt: 4deg;
      display: grid;
      place-items: center;
      inline-size: var(--art-tile);
      block-size: var(--art-tile);
      border-radius: var(--radius-lg);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .tile:first-child {
      rotate: calc(-1 * var(--art-tilt));
    }
    .tile:last-child {
      rotate: var(--art-tilt);
    }
  `,
})
export class TypeTiles {
  protected readonly types = [
    { icon: 'task', name: $localize`Task` },
    { icon: 'bug', name: $localize`Bug` },
    { icon: 'epic', name: $localize`Epic` },
  ] as const;
}
