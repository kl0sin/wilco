import { Component, ElementRef, computed, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { IssueLink } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { PersonLabel } from '../ui/atoms/person-label';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { ListRow } from '../ui/molecules/list-row';
import { removeName } from './link-words';

let rows = 0;

/** One linked issue (links design "A row" and "Remove"): the lists' row molecule on its `li` (`wl-row`: the hover, the divider and the ring are the issue list's), drawn from `IssueRow`'s atoms. It leads with the status glyph, then the key and the title inside the row's link (`a[appListRow]`, stretched over the row, named by them, described by the status and the assignee), then the assignee named, then Remove. That is the one stated difference from the issue list's row: no type, priority, size or labels. Its cells take the columns of the section's card grid (its subgrid: glyph, key, title, assignee, Remove), so keys line up across every group and the picker's results. */
@Component({
  // An attribute component on the `li`, so the row stays a direct child of its `ul.wl-list` and the card's grid holds, as `CommentEntry` is on its `li`.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[appLinkRow]',
  host: { class: 'wl-row' },
  imports: [RouterLink, ListRow, IssueKey, StatusGlyph, PersonLabel, ButtonDirective, Icon],
  template: `
    @let issue = link().issue;
    <span class="glyph" [id]="ids.status"
      ><app-status-glyph [color]="issue.status.color" /><span class="tw:sr-only">{{
        issue.status.name
      }}</span></span
    >
    <a
      class="link"
      appListRow
      [details]="ids.status + ' ' + ids.who"
      [routerLink]="['/issues', issue.key]"
      [attr.data-peek]="issue.key"
      ><app-issue-key class="key" size="sm" [key]="issue.key" />&ngsp;<span
        class="title"
        [class.quiet]="done()"
        >{{ issue.title }}</span
      ></a
    >
    <!-- Out of sight, the description says who has it: the assignee's track is 0 under 640 px. -->
    <span class="tw:sr-only" [id]="ids.who">
      @if (issue.assignee; as who) {
        <ng-container i18n>Assigned to {{ who.name }}</ng-container>
      } @else {
        <ng-container i18n>Unassigned</ng-container>
      }
    </span>
    <app-person-label class="who" aria-hidden="true" [person]="issue.assignee" [size]="20" />
    @if (canRemove()) {
      <button
        #removeButton
        type="button"
        class="remove"
        appButton="ghost"
        size="sm"
        [unavailable]="pending()"
        [attr.aria-label]="removeLabel()"
        (click)="remove.emit(link())"
      >
        <app-icon name="close" />
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      align-items: center;
      min-block-size: var(--control-xxl);
      padding-block: var(--space-4);
      /* The card grid carries the inset as its padding (padding on a subgrid would shift only its edge cells, not its tracks): the row reaches back over it, so its hover, divider and ring span the card, and its cells stay on the card's tracks. */
      margin-inline: calc(-1 * var(--entries-inset)) calc(-1 * var(--space-12));
      padding-inline: var(--entries-inset) var(--space-12);
      /* Its picture while it leaves or returns is drawn on the card's surface (motion.css). */
      view-transition-class: wl-row;
    }
    .glyph {
      grid-column: 1;
      display: flex;
    }
    .link {
      grid-column: 2 / 4;
      display: grid;
      grid-template-columns: subgrid;
      align-items: center;
      min-inline-size: 0;
    }
    /* The title wraps in whole words, as the issue list's (issue-row.ts): with the row's 4 px, 10 over and under it, so a one-line row stays 44 px. */
    .title {
      min-inline-size: 0;
      margin-block: var(--space-6);
      overflow-wrap: break-word;
      font-weight: var(--fw-medium);
    }
    .title.quiet {
      color: var(--text3);
    }
    .who {
      grid-column: 4;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    /* Over the link's stretched hit area; out of sight until the row is hovered or it has focus, always on touch and on a phone. */
    .remove {
      grid-column: 5;
      z-index: var(--z-content);
      --button-width: var(--control-sm);
      --button-pad: 0;
      border-radius: var(--radius-md);
      color: var(--text3);
      opacity: 0;
    }
    :host(:hover) .remove {
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    :host(:hover) .remove,
    .remove:focus-visible {
      opacity: 1;
    }
    .remove:hover {
      color: var(--text);
    }
    /* Shown back by an Undo and inert until its answer: faded as any unavailable button, and in sight, since focus goes to it. */
    :host .remove[aria-disabled='true'] {
      opacity: 0.5;
    }
    @media (hover: none) {
      .remove {
        opacity: 1;
      }
    }
    @media (width < 640px) {
      .remove {
        opacity: 1;
      }
      .who {
        display: none;
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .remove {
        opacity: 1;
      }
      .who {
        display: none;
      }
    }
  `,
})
export class LinkRow {
  readonly link = input.required<IssueLink>();
  readonly canRemove = input(false);
  /** Inert until the answer of an Undo gives the row its new id. */
  readonly pending = input(false);
  readonly remove = output<IssueLink>();
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('removeButton');
  protected readonly done = computed(() => this.link().issue.status.category === 'done');
  protected readonly removeLabel = computed(() => removeName(this.link().issue.key));
  private readonly base = `wl-link-row-${++rows}`;
  protected readonly ids = { status: `${this.base}-status`, who: `${this.base}-who` };

  /** After a remove of the row before it, a refused remove of this one, and an Undo that brought it back. */
  focusRemove(): void {
    this.button()?.nativeElement.focus();
  }
}
