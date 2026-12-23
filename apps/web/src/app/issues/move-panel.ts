import {
  Component,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Status } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { FormField } from '../ui/molecules/form-field';
import { RadioTile, RadioTiles } from '../ui/molecules/radio-tiles';
import { WholeKeys } from '../ui/atoms/whole-keys';
import { ID_PREFIX } from './id-prefix';

const CHOOSE = $localize`Choose a resolution.`;
const WRITE_WHY = $localize`Write why first`;

/** Confirms a move to one status: its resolution when it has a list, and an optional note. Sends nothing itself. issue-c frames 12, 14 and 22: a page card under the status row, the resolutions as compact radio tiles (one column under 640), the note without a resize grip; it enters with wl-enter and leaves at once. */
@Component({
  selector: 'app-move-panel',
  imports: [
    StatusGlyph,
    ButtonDirective,
    Icon,
    InputDirective,
    IssueKey,
    LinkDirective,
    RouterLink,
    FormField,
    RadioTiles,
    RadioTile,
    WholeKeys,
  ],
  templateUrl: './move-panel.html',
  host: { '(keydown.escape)': 'cancelled.emit()' },
  styles: `
    :host {
      --move-panel-pad-end: 22px; /* the card's foot, as drawn (frame 12) */
      display: block;
    }
    section {
      display: flex;
      flex-direction: column;
      padding: var(--space-20) var(--space-24) var(--move-panel-pad-end);
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      margin: 0 0 var(--space-16);
      font-size: var(--fs-emphasis);
      line-height: var(--lh-emphasis);
      font-weight: var(--fw-strong);
    }
    /* Who hears and when: the mail glyph beside words in ink that wrap under themselves, the setting's link at their end. */
    .hear {
      display: flex;
      align-items: start;
      gap: var(--space-8);
      margin: 0 0 var(--space-18);
      line-height: var(--lh-long);
    }
    .hear app-icon {
      flex: none;
      align-items: center;
      block-size: 1lh;
      color: var(--text3);
    }
    /* Frame 12's compact tiles: the resolution's name alone, 12/14 padding, 10 apart, an 18 px dot. */
    app-radio-tiles {
      --radio-tiles-gap: var(--space-10);
      --radio-box: var(--space-18);
    }
    app-radio-tile {
      --radio-tile-pad: var(--space-12) var(--space-14);
      --radio-tile-heading-size: var(--fs-body);
      --radio-tile-heading-line: var(--lh-small);
    }
    textarea {
      --input-resize: none;
    }
    app-radio-tiles + app-form-field,
    .actions {
      margin-block-start: var(--space-18);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12);
    }
    @media (width < 640px) {
      section {
        padding: var(--space-18) var(--space-16) var(--space-20);
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      section {
        padding: var(--space-18) var(--space-16) var(--space-20);
      }
    }
  `,
})
export class MovePanel {
  /** Before each fixed id (`id-prefix.ts`): empty on the page, the frame's own in a preview. */
  protected readonly ids = inject(ID_PREFIX);
  readonly status = input.required<Status>();
  /** The issue moved, named in the heading where the panel stands apart from it (the board's: "Move FLT-449 to Closed", board-c-moves frame 04); none on the issue page. */
  readonly key = input<string | null>(null);
  /** The note's label in place of "Note" (an idea's Not doing and Shipped, ideas design "Stages and their plain names"), without the placeholder. */
  readonly noteLabel = input<string | null>(null);
  /** The note must be written: Move stays unavailable while it is blank and says "Write why first" once when it is tried. */
  readonly noteRequired = input(false);
  /** On a request moved to a done status (solved-when-shipped design): who hears and when, and the project's setting while the fix would hold it. */
  readonly hear = input<{
    text: string;
    setting: { label: string; link: readonly string[] } | null;
  } | null>(null);
  readonly confirmed = output<{ resolution?: string; note?: string }>();
  readonly cancelled = output<void>();
  /** The chosen resolution, `''` while none is. */
  protected readonly resolution = signal('');
  protected readonly note = signal('');
  protected readonly error = signal('');
  protected readonly noteError = signal<string | null>(null);
  protected readonly noteWord = $localize`Note`;
  protected readonly notePlaceholder = $localize`What changed, for whoever reads the history`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly tiles = viewChild(RadioTiles);

  constructor() {
    afterNextRender(() => this.host.querySelector<HTMLElement>('input, textarea')?.focus());
    // Move unavailable for a blank required note swallows its press (the button atom, in the capture phase); the panel hears it first and says why.
    this.host.addEventListener(
      'click',
      (event) => {
        if ((event.target as Element).closest('[data-move]') && this.blankRequired()) this.askWhy();
      },
      { capture: true },
    );
  }

  private blankRequired(): boolean {
    return this.noteRequired() && this.note().replaceAll('\u0000', '').trim() === '';
  }

  private askWhy(): void {
    this.noteError.set(WRITE_WHY);
    this.host.querySelector<HTMLElement>('textarea')?.focus();
  }

  protected typeNote(text: string): void {
    this.note.set(text);
    if (text.trim()) this.noteError.set(null);
  }

  protected move(): void {
    // PostgreSQL text cannot hold U+0000, and the API refuses it.
    const note = this.note().replaceAll('\u0000', '').trim();
    if (this.blankRequired()) return this.askWhy();
    const resolution = this.resolution();
    if (this.status().resolutions.length > 0 && resolution === '') {
      this.error.set(CHOOSE);
      this.tiles()?.focus();
      return;
    }
    this.confirmed.emit({
      ...(resolution === '' ? {} : { resolution }),
      ...(note === '' ? {} : { note }),
    });
  }
}
