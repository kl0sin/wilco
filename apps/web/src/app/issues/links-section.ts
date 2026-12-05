import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import type { IssueLink, IssueListItem, LinkAs, ProjectListItem } from '@wilco/contracts';
import type { RecentIssue } from '../commands/recent-issues';
import { ReorderCard } from '../ui/atoms/reorder-card';
import { reordering } from '../ui/atoms/reorder-motion';
import { mayWork } from '../session/project-role';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { LinkPicker } from './link-picker';
import { LinkRow } from './link-row';
import { LINK_GROUPS, LINK_ORDER } from './link-words';
import { Enter } from '../ui/atoms/enter-leave';

const LINK = $localize`Link an issue`;
const DONE = $localize`Done linking`;

let sections = 0;
const projectOf = (key: string) => key.slice(0, key.lastIndexOf('-'));

/** "Linked issues" on the issue page (links design "The heading row", "The lead, with no links", "The card", "The groups"), between the description and Activity, with Activity's spacing: the h2 and, for a person who may link, "Link an issue" with its cap L beside it (as Description's Edit has E), "Done linking" and Esc while the picker is open. With no links, Activity's lead and no card; a person who may not link sees nothing then, and the host takes no room. With links, one `.wl-card` whose content is one grid (glyph, key, title, assignee, Remove), so keys line up across every group and the picker's results: each group an h3 and a `ul.wl-list` of `LinkRow`s, Blocked by first and in the blocked colour while one of its issues is open; the picker at the card's foot under the list's divider. No count anywhere. Sends nothing itself. */
@Component({
  selector: 'app-links-section',
  host: {
    class: 'wl-links-section',
    '[class.gone]': '!shown()',
    '(keydown.escape)': 'escape($event)',
  },
  imports: [Enter, ButtonDirective, Icon, KeyCap, LinkPicker, LinkRow, ReorderCard],
  template: `
    @if (shown()) {
      <!-- Links the card's reorder rules (reorder-card.css) with the section. -->
      <div class="head" appReorderCard>
        <h2 i18n>Linked issues</h2>
        @if (canLink()) {
          <button
            #button
            type="button"
            class="toggle"
            appButton="ghost"
            size="sm"
            [attr.aria-expanded]="picking()"
            [attr.aria-controls]="picking() ? uid + '-picker' : null"
            [attr.aria-keyshortcuts]="picking() ? 'Escape' : 'L'"
            (click)="toggled.emit()"
          >
            <app-icon name="link" [size]="12" />{{ picking() ? doneText : linkText }}
          </button>
          <!-- Beside the button, not in it, as Edit's E (WCAG 2.5.3). -->
          <app-key-cap class="cap" [key]="picking() ? 'Esc' : 'L'" />
        }
      </div>
      @if (!drawn().length) {
        <p class="lead" i18n>What this issue waits for, blocks or repeats.</p>
      }
      @if (drawn().length || picking()) {
        <!-- A reading place (issue preview plan, call 5): Space or Alt-click on a row previews it, J and K walk the rows as drawn. -->
        <div
          class="wl-card links"
          data-peek-list
          [style.view-transition-name]="sliding() ? 'links-card' : null"
          [class.under-lead]="!drawn().length"
          [style.--links-remove]="removable() ? null : '0px'"
        >
          @for (group of groups(); track group.as; let last = $last) {
            <h3
              [id]="uid + '-' + group.as"
              [class.blocked]="group.blocked"
              [style.view-transition-name]="sliding() ? 'links-' + group.as : null"
            >
              {{ group.label }}
            </h3>
            <ul
              class="wl-list"
              [class.last]="last && !picking()"
              [attr.aria-labelledby]="uid + '-' + group.as"
            >
              <!-- Tracked by the other end: an Undo's answer swaps the link's id, and the row (with focus on its Remove) stays. -->
              @for (link of group.links; track link.issue.id) {
                <li
                  appLinkRow
                  [link]="link"
                  [canRemove]="mayRemove(link)"
                  [pending]="pending().has(link.id)"
                  [appEnter]="sliding() ? [] : entering()"
                  [style.view-transition-name]="sliding() ? 'row-' + link.issue.id : null"
                  [style.view-transition-class]="
                    sliding() && pending().has(link.id) ? 'wl-row wl-arriving' : null
                  "
                  (remove)="remove.emit($event)"
                ></li>
              }
            </ul>
          }
          @if (picking()) {
            <app-link-picker
              [id]="uid + '-picker'"
              [style.view-transition-name]="sliding() ? 'links-picker' : null"
              [class.under]="drawn().length > 0"
              [issue]="issue()"
              [links]="links()"
              [projects]="projects()"
              [recent]="recent()"
              [results]="results()"
              [searching]="searching()"
              [busy]="busy()"
              [note]="note()"
              [(wording)]="wording"
              (query)="query.emit($event)"
              (pick)="link.emit($event)"
              (dismiss)="toggled.emit()"
            />
          }
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    /* Nothing drawn: no room taken, so the column's gap does not stand twice. */
    :host(.gone) {
      display: none;
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--space-12);
      min-block-size: var(--control-sm);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-semibold);
    }
    /* As Description's Edit: quiet until pointed at, its padding hanging past the column's edge. */
    .toggle {
      --button-pad: var(--space-10);
      --button-gap: var(--space-6);
      margin-inline: auto calc(-1 * var(--space-6));
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .toggle:hover,
    .toggle:focus-visible {
      color: var(--text);
    }
    /* Its ring inside its own box, as Edit's: the L cap stands at its edge. */
    .toggle:focus-visible {
      outline-offset: var(--focus-offset-inset);
    }
    .cap {
      margin-inline-start: calc(-1 * var(--space-6));
    }
    /* Activity's lead, exactly. */
    .lead {
      margin: var(--space-8) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* One grid for every group (not .card: the legacy global of that name would round it at the panel's radius) and the picker's results; the inset is the card's padding, and every full-width child reaches back over it (a subgrid's padding moves only its edge cells). */
    .links {
      --entries-inset: var(--space-20);
      display: grid;
      grid-template-columns: var(--space-14) auto minmax(0, 1fr) auto var(
          --links-remove,
          var(--control-sm)
        );
      column-gap: var(--space-10);
      margin-block-start: var(--space-12);
      padding: 0 var(--space-12) var(--space-6) var(--entries-inset);
      /* While a row leaves or returns, its picture stretches to its new height under the sliding rows, which slide inside it, clipped to its corners (reorder-card.css, wl-card). */
      view-transition-class: wl-card;
      view-transition-group: contain;
    }
    .links.under-lead {
      margin-block-start: var(--space-16);
    }
    h3 {
      grid-column: 1 / -1;
      margin: 0;
      padding: var(--space-14) 0 var(--space-2);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text3);
      /* Its picture, as a row's, is drawn on the card's surface while it slides, so it covers a row fading under it. */
      view-transition-class: wl-row;
    }
    h3.blocked {
      color: var(--chip-danger-text);
    }
    /* Several lists in one card: none rounds a corner mid-card; only the last one, at the card's foot, follows its corners. */
    ul.wl-list {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: subgrid;
      border-radius: 0;
      margin-inline: calc(-1 * var(--entries-inset)) calc(-1 * var(--space-12));
      padding-inline: var(--entries-inset) var(--space-12);
    }
    ul.last {
      border-end-start-radius: var(--radius-card);
      border-end-end-radius: var(--radius-card);
    }
    .under {
      margin-block-start: var(--space-6);
      box-shadow: var(--divider);
    }
    @media (width < 640px) {
      .links {
        --entries-inset: var(--space-16);
        grid-template-columns: var(--space-14) auto minmax(0, 1fr) 0 var(
            --links-remove,
            var(--control-sm)
          );
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .links {
        --entries-inset: var(--space-16);
        grid-template-columns: var(--space-14) auto minmax(0, 1fr) 0 var(
            --links-remove,
            var(--control-sm)
          );
      }
    }
  `,
})
export class LinksSection {
  readonly issue = input.required<{ id: string; key: string }>();
  readonly links = input.required<readonly IssueLink[]>();
  /** mayWork(this issue's project). */
  readonly canLink = input.required<boolean>();
  /** IssueStore.projects() (decision 12): each cross-project row's Remove and the picker's marks. */
  readonly projects = input.required<readonly ProjectListItem[] | null>();
  /** Passed through to the picker. */
  readonly recent = input.required<readonly RecentIssue[]>();
  readonly results = input<readonly IssueListItem[] | null>(null);
  readonly searching = input(false);
  /** The picker is open. */
  readonly open = input(false);
  /** A link is on its way. */
  readonly busy = input(false);
  /** A refusal of the last link, for the picker's note line. */
  readonly note = input<string | null>(null);
  /** Rows shown back by an Undo, inert until their answer. */
  readonly pending = input<ReadonlySet<string>>(new Set());
  readonly toggled = output();
  readonly query = output<string>();
  readonly link = output<{ as: LinkAs; key: string }>();
  readonly remove = output<IssueLink>();

  protected readonly uid = `wl-links-${++sections}`;
  protected readonly linkText = LINK;
  protected readonly doneText = DONE;
  /** Kept here, so a later opening on the same page keeps the last choice. */
  protected readonly wording = signal<LinkAs>('blocked_by');
  /** Rows added after the first render fade in; the first ones arrive with the page. */
  protected readonly entering = signal<readonly string[]>([]);
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');
  private readonly picker = viewChild(LinkPicker);
  private readonly rows = viewChildren(LinkRow);

  /** The links this section draws: the delivers wordings are the idea's page's and the line under the title's (Ideas design, "The delivers link"). */
  protected readonly drawn = computed(() =>
    this.links().filter((link) => LINK_ORDER.includes(link.as)),
  );
  protected readonly shown = computed(() => this.canLink() || this.drawn().length > 0);
  protected readonly picking = computed(() => this.open() && this.canLink());
  protected readonly groups = computed(() =>
    LINK_ORDER.map((as) => {
      const of = this.drawn().filter((link) => link.as === as);
      const open = of.filter((link) => link.issue.status.category !== 'done');
      return {
        as,
        label: LINK_GROUPS[as],
        blocked: as === 'blocked_by' && open.length > 0,
        links: [...open, ...of.filter((link) => link.issue.status.category === 'done')],
      };
    }).filter((group) => group.links.length > 0),
  );
  protected readonly removable = computed(() => this.drawn().some((link) => this.mayRemove(link)));
  /** A row leaves or returns (a remove, its Undo): the rows, the group heads, the picker and the card take names and slide in the page's reorder motion; a row that returns takes the transition's fade, not its own enter. */
  protected readonly sliding = computed(() => reordering().has('links'));

  constructor() {
    afterNextRender(() => this.entering.set(['wl-enter']));
  }

  /** Only where the person may change both ends: this issue's project, and the other end's from the project list (none while it is not there). */
  protected mayRemove(link: IssueLink): boolean {
    if (!this.canLink()) return false;
    const other = projectOf(link.issue.key);
    if (other === projectOf(this.issue().key)) return true;
    return mayWork(this.projects()?.find((project) => project.key === other));
  }

  /** Escape closes the picker from anywhere in the section, as the button's Esc promises; the field clears its text first and stops it there. */
  protected escape(event: Event): void {
    if (!this.picking()) return;
    event.preventDefault();
    this.toggled.emit();
  }

  focusButton(): void {
    this.button()?.nativeElement.focus();
  }

  focusField(): void {
    this.picker()?.focusField();
  }

  /** Empties the picker's field after a link, for the next one. */
  clearPicker(): void {
    this.picker()?.clear();
  }

  focusRemove(linkId: string): boolean {
    const row = this.rows().find((each) => each.link().id === linkId);
    row?.focusRemove();
    return !!row;
  }
}
