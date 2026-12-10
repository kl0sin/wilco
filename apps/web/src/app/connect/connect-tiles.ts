import { Component, computed, input, model } from '@angular/core';
import { Icon, type IconName } from '../ui/atoms/icon';

/** What a person connects (connect-simple prototype): the six tiles, the wilco CLI among them. */
export type Use = 'desktop' | 'code' | 'claudeai' | 'codex' | 'cli' | 'other';
export const USES: readonly Use[] = ['desktop', 'code', 'claudeai', 'codex', 'cli', 'other'];
export const isUse = (value: unknown): value is Use => USES.includes(value as Use);

/** Where this wilco is, as the steps need it: on this computer (a loopback address), on a company network (https the owner has not said is public), or on the internet (WILCO_PUBLIC with https). */
export type Install = 'local' | 'vpn' | 'public';

/** The icon of an assistant by the name it connects under, for the tiles and "Your connections". */
export function assistantIcon(name: string): IconName {
  if (name === 'Claude Desktop' || name === 'Claude') return 'desktop';
  if (name === 'Claude Code') return 'terminal';
  if (name === 'Codex') return 'code';
  if (name === 'wilco CLI') return 'prompt';
  return 'plug';
}

let groups = 0;

/** "What do you use?" (connect-simple prototype): six tiles across the sheet, native radios in a fieldset, so the arrow keys move and a screen reader says "1 of 6". The chosen tile has the selected ring, never orange; it says "Connected as …, just now" once its assistant connected. claude.ai says "Not with this wilco" where Claude's servers cannot reach it. Six stand in one row from 770 px of room, three to a row below it (six there would be narrower than a tile's longest word), and below 460 px the tiles are rows. */
@Component({
  selector: 'app-connect-tiles',
  imports: [Icon],
  template: `
    <fieldset>
      <legend i18n>What do you use?</legend>
      <div class="opts">
        @for (tile of tiles(); track tile.value) {
          <label class="opt">
            <input
              type="radio"
              [name]="name"
              [value]="tile.value"
              [checked]="use() === tile.value"
              (change)="use.set(tile.value)"
            />
            <span class="ic" aria-hidden="true"><app-icon [name]="tile.icon" [size]="20" /></span>
            <span class="words">
              <b>{{ tile.name }}</b>
              @if (use() === tile.value && connectedAs(); as who) {
                <span class="sub ok"
                  ><app-icon name="check" /><span i18n>Connected as {{ who }}, just now</span></span
                >
              } @else {
                <span class="sub">{{ tile.sub }}</span>
              }
            </span>
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    :host {
      --connect-tile-height: 138px; /* the prototype's 108 of content and its padding */
      container: tiles / inline-size;
      display: block;
    }
    fieldset {
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      padding: 0;
      margin-block-end: var(--space-12);
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
    }
    .opts {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: var(--space-12);
    }
    .opt {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      min-block-size: var(--connect-tile-height);
      padding: var(--space-14) var(--space-16) var(--space-16);
      border-radius: var(--radius-tile);
      background: var(--card);
      box-shadow: var(--card-shadow);
      cursor: pointer;
      transition: var(--transition-colors), var(--transition-press);
    }
    /* The native radio, transparent, over the whole tile: a click anywhere on it is the radio's own. */
    input {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }
    @media (hover: hover) {
      .opt:hover {
        background-image: linear-gradient(var(--hover-veil), var(--hover-veil));
      }
    }
    .opt:active {
      transform: scale(var(--press-scale));
    }
    .opt:has(input:checked) {
      box-shadow: var(--ring-selected), var(--card-shadow);
    }
    .opt:has(input:focus-visible) {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
    }
    input:focus-visible {
      outline: none;
    }
    .ic {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: var(--control-lg);
      block-size: var(--control-lg);
      border-radius: var(--radius-md);
      background: var(--canvas);
      box-shadow: var(--ring-hairline);
      color: var(--text2);
    }
    .opt:has(input:checked) .ic {
      color: var(--text);
    }
    .words {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-inline-size: 0;
    }
    b {
      font-size: var(--fs-emphasis);
      line-height: var(--lh-emphasis);
      font-weight: var(--fw-strong);
    }
    .sub {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .sub.ok {
      display: flex;
      align-items: flex-start;
      gap: var(--space-4);
      color: var(--text);
      font-weight: var(--fw-ui);
    }
    .sub.ok app-icon {
      flex: none;
      margin-block-start: var(--space-2);
      color: var(--chip-ok);
    }
    /* Middle: two rows of three, the same tiles. */
    @container tiles (width < 770px) {
      .opts {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
    /* Narrow: a list of rows, the icon at the start. */
    @container tiles (width < 460px) {
      .opts {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-8);
      }
      .opt {
        flex-direction: row;
        align-items: center;
        gap: var(--space-12);
        min-block-size: calc(var(--control-xxl) + 2 * var(--space-10));
        padding: var(--space-10) var(--space-14);
      }
    }
  `,
})
export class ConnectTiles {
  /** The chosen tile, null on a first visit. */
  readonly use = model<Use | null>(null);
  readonly install = input.required<Install>();
  /** The name the chosen tile's assistant connected under, once it did. */
  readonly connectedAs = input<string | null>(null);
  protected readonly name = `wl-connect-use-${++groups}`;
  protected readonly tiles = computed(() => {
    const away = this.install() !== 'public';
    return [
      {
        value: 'desktop',
        name: 'Claude Desktop',
        icon: 'desktop',
        sub: $localize`The app on your computer`,
      },
      { value: 'code', name: 'Claude Code', icon: 'terminal', sub: $localize`In the terminal` },
      {
        value: 'claudeai',
        name: 'claude.ai',
        icon: 'globe',
        sub: away ? $localize`Not with this wilco` : $localize`In the browser`,
      },
      { value: 'codex', name: 'Codex', icon: 'code', sub: $localize`In the terminal` },
      { value: 'cli', name: 'wilco CLI', icon: 'prompt', sub: $localize`Commands in the terminal` },
      { value: 'other', name: $localize`Other`, icon: 'plug', sub: $localize`Any other assistant` },
    ] satisfies { value: Use; name: string; icon: IconName; sub: string }[];
  });
}
