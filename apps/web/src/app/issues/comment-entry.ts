import { Clipboard } from '@angular/cdk/clipboard';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DatePipe } from '@angular/common';
import { Component, inject, input, output } from '@angular/core';
import type { Comment } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { MarkdownView } from './markdown-view';
import { VIA } from './via';

/** One comment in the issue's stream (comments design "The two kinds of row, side by side" and "The deleted line"; plan Task 2.5): the `li` itself of the one `ol.wl-entries`, so the shared grid holds. The author's face; "Anna K. commented" and the channel, as a change row words them; one third cell holding "⋯", the edited mark and the time as a link to the comment; the body through the description's read view (`app-markdown`, the one Markdown path) under the first line, across the body and time columns. A deleted comment is a quiet line with no body and no "⋯", at the comment's own time; its body is never rendered, whatever the answer held. "⋯" shows on hover, focus within and touch, and holds Copy link only until people write on the page (plan decision 9). */
@Component({
  // An attribute component on the `li`, so the row stays a direct child of `ol.wl-entries` and the shared grid holds (comments plan Task 2.5).
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[appCommentEntry]',
  imports: [
    DatePipe,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ButtonDirective,
    Face,
    Icon,
    MenuItem,
    MenuPanel,
    MarkdownView,
  ],
  host: {
    '[attr.id]': "'comment-' + comment().id",
    tabindex: '-1',
    '[class.deleted]': '!!comment().deleted',
  },
  template: `
    @let shown = comment();
    @let at = shown.occurredAt | date: 'EEE d MMM, HH:mm';
    @if (shown.deleted; as gone) {
      @let own = gone.by.id === shown.author.id;
      @let deletedAt = gone.at | date: 'EEE d MMM, HH:mm';
      <span class="face quiet"><app-face [person]="gone.by" [size]="24" decorative /></span>
      <div class="body">
        <p class="first">
          <b class="who">{{ gone.by.name }}</b>&ngsp;
          @if (own) {
            <span class="line" i18n>deleted a comment</span>
          } @else {
            <span class="line" i18n>deleted {{ shown.author.name }}'s comment</span>
          }
          @if (gone.clientName; as name) {
            <span class="via" i18n
              >&nbsp;{{ via[gone.via] }} · <span class="client">{{ name }}</span></span
            >
          } @else {
            <span class="via">&nbsp;{{ via[gone.via] }}</span>
          }
        </p>
      </div>
      @let deletedWords = deletedLabel(deletedAt ?? '');
      <time [attr.datetime]="shown.occurredAt" [title]="deletedWords"
        ><span aria-hidden="true">{{ at }}</span
        ><span class="tw:sr-only">{{ deletedWords }}</span></time
      >
    } @else {
      <span class="face"><app-face [person]="shown.author" [size]="24" decorative /></span>
      <div class="body">
        <p class="first">
          <b class="who">{{ shown.author.name }}</b>&ngsp;<span class="line" i18n>commented</span>
          @if (shown.clientName; as name) {
            <span class="via" i18n
              >&nbsp;{{ via[shown.via] }} · <span class="client">{{ name }}</span></span
            >
          } @else {
            <span class="via">&nbsp;{{ via[shown.via] }}</span>
          }
        </p>
      </div>
      <span class="meta">
        <button
          type="button"
          class="more"
          appButton="ghost"
          size="sm"
          [cdkMenuTriggerFor]="menu"
          [cdkMenuPosition]="positions"
          [attr.aria-label]="actions(shown.author.name, at ?? '')"
        >
          <app-icon name="more" />
        </button>
        @if (shown.editedAt; as edited) {
          @let editedWords = editedLabel((edited | date: 'EEE d MMM, HH:mm') ?? '');
          <span class="edited" [title]="editedWords"
            ><span aria-hidden="true" i18n>edited</span
            ><span class="tw:sr-only">{{ editedWords }}</span></span
          >
        }
        <a
          class="when"
          [href]="link()"
          title="Link to this comment"
          i18n-title
          (click)="open($event)"
          ><time [attr.datetime]="shown.occurredAt">{{ at }}</time></a
        >
      </span>
      <app-markdown class="text" [source]="shown.body" />
    }

    <ng-template #menu>
      <div cdkMenu appMenuPanel>
        <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="copy()" i18n>
          Copy link
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    /* The row, its divider, the time's look and the third cell's place are the shared .wl-entries (ui/molecules/entries.css); the face, the first line and the channel restate the change row's (activity-list.ts), which its encapsulated styles keep to itself. */
    .face {
      display: flex;
      align-self: start;
      inline-size: max-content;
      margin-block-start: calc(-1 * var(--space-2));
      border-radius: var(--radius-round);
      box-shadow: var(--ring-edge);
    }
    .body {
      min-inline-size: 0;
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .first {
      margin: 0;
    }
    .who {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .via {
      margin-inline-start: var(--space-4);
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    /* "⋯", "edited" and the time on one line ending at the cell's end; the 28 px button sits in the first line's 20 by its negative margins, so the time stands where a change row's does. */
    .meta {
      display: inline-flex;
      align-items: center;
      justify-content: end;
      gap: var(--space-8);
      padding-block-start: 0;
    }
    .more {
      margin-block: calc(-1 * var(--space-4));
      opacity: 0;
    }
    /* It fades in under the pointer; on keyboard focus it is there at once, so its ring shows. */
    :host(:hover) .more {
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    :host(:hover) .more,
    :host(:focus-within) .more,
    .more[aria-expanded='true'] {
      opacity: 1;
    }
    .edited {
      font-size: var(--fs-caption);
      line-height: var(--lh-mono-xs);
      color: var(--text3);
    }
    /* 24 px tall to the pointer (the target size), drawn in the 16 px line. */
    .when {
      display: flex;
      padding-block: var(--space-4);
      margin-block: calc(-1 * var(--space-4));
      color: var(--text3);
      text-decoration: none;
      border-radius: var(--radius-sm);
    }
    .when:hover {
      text-decoration: underline;
    }
    /* The body on the card's surface, from 6 under the first line, over the body and time columns, so a long comment takes the card's measure. */
    .text {
      display: block;
      grid-column: 2 / -1;
      min-inline-size: 0;
      margin-block-start: var(--space-6);
    }
    /* The deleted line is quiet: the sentence in the faint ink, the name a step up, the face at half strength. */
    :host(.deleted) .body {
      color: var(--text3);
    }
    :host(.deleted) .who {
      color: var(--text2);
    }
    .quiet {
      opacity: 0.5;
    }
    @media (pointer: coarse) {
      .more {
        opacity: 1;
      }
    }
    /* Under 640 the time goes under the first line (entries.css); "⋯" is pinned at the row's top end, and the first line leaves it room. */
    @media (width < 640px) {
      .meta {
        justify-content: start;
        padding-block-start: var(--space-6);
      }
      .more {
        position: absolute;
        inset-block-start: var(--space-10);
        inset-inline-end: var(--entries-inset);
        margin: 0;
      }
      :host(:not(.deleted)) .body {
        padding-inline-end: calc(var(--control-sm) + var(--space-8));
      }
    }
  `,
})
export class CommentEntry {
  readonly comment = input.required<Comment>();
  /** The absolute address of this comment, for Copy link and the time's href. */
  readonly link = input.required<string>();
  /** The clipboard's answer, for the page's toast. */
  readonly copied = output<boolean>();
  /** A plain left click on the time link, its default prevented (plan decision 25): the page sets the address and lands, so a second click lands again. */
  readonly follow = output<string>();
  private readonly clipboard = inject(Clipboard);
  protected readonly via = VIA;
  protected readonly positions = MENU_POSITIONS;

  protected actions(name: string, time: string): string {
    return $localize`Actions for ${name}:name:'s comment, ${time}:time:`;
  }

  /** Bound as properties, not as i18n attributes with interpolations, whose runtime would enter the main chunk. */
  protected deletedLabel(time: string): string {
    return $localize`deleted ${time}:time:`;
  }

  protected editedLabel(time: string): string {
    return $localize`Edited ${time}:time:`;
  }

  protected open(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.follow.emit(this.comment().id);
  }

  protected copy(): void {
    this.copied.emit(this.clipboard.copy(this.link()));
  }
}
