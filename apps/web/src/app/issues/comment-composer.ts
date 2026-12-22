import { Component, ElementRef, computed, inject, input, output, viewChild } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { CommentForm } from './comment-form';
import { DESCRIPTION_EDITOR } from './description-field';
import { IssueStore } from './issue.store';

const LABEL = $localize`Comment`;
const SEND = $localize`Comment`;
const SENDING = $localize`Sending the comment…`;
const PLACEHOLDER = $localize`Write a comment`;
/** A tool click this soon after, and this near, the click that opened the form is that click's second (comments design, variant A). */
const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PX = 8;

/** Who a reply to the customer goes to (Customer Service design, "Reply to customer"). */
export interface ReplyTo {
  /** The person the button names: "Send to Lena P.". */
  first: string;
  /** Everyone it is emailed to: "Marek D. and Lena P."; '' when nobody is (the install sends no mail, or nobody is left to mail). */
  people: string;
  /** Whether `people` is one person ("Lena P. gets it by email"). */
  one?: boolean;
  company: string;
}

interface Point {
  x: number;
  y: number;
}

/** Where the face and the closed field's words stood, from the composer's corner. */
export interface ComposerPlace {
  face: Point | null;
  words: Point | null;
}

/** Shows `el` where `ref` (itself by default, its first line `inset` lower) stood, `from`, then lets it slide to where it is, on the motion tokens: transform only. */
function slide(
  el: HTMLElement | null,
  from: Point | null,
  corner: DOMRect,
  ref: HTMLElement | null = el,
  inset = 0,
): void {
  if (!el || !ref || !from) return;
  const box = ref.getBoundingClientRect();
  const dx = from.x - (box.left - corner.left);
  const dy = from.y - (box.top + inset - corner.top);
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
  el.style.transition = 'none';
  el.style.transform = `translate(${dx}px, ${dy}px)`;
  el.getBoundingClientRect();
  el.style.transition = 'transform var(--dur-base) var(--curve-move)';
  el.style.transform = '';
  const done = (event: Event) => {
    if (event.target !== el) return;
    el.removeEventListener('transitionend', done);
    el.style.removeProperty('transition');
  };
  el.addEventListener('transitionend', done);
}
/** The first row of the issue's Activity card (comments design "The composer" and "The read-only line"; plan Task 3.6), on the rows' grid and inset so its face and text line up with every row under it, with the rows' hairline below it while the list has a row. Collapsed (variant A, "Quiet field"): the person's face and "Write a comment", a button drawn as a quiet field over the body and time columns; a click, Enter, Space or a printed key opens it; pointing at it or focusing it starts the editor's chunk, and only opening it mounts the editor, so reading an issue never loads it. While a draft Escape closed waits, "Draft kept" stands at the closed field's end, as text with the restored line's clock (issue preview design, "Drafts"). Opened: `CommentForm` with Comment and its key cap (Escape closes it keeping the draft, Cancel throws it away), drawn from the same surface: the Activity card calls `place` before and `settle` after, and leads the rows below. For a person who may not comment, while it is closed: the lock and one quiet line saying why. An open form stays whatever the role turns to (plan decision 27): the page passes `readOnly`, and only Close lets the line show. Sends nothing itself. */
@Component({
  selector: 'app-comment-composer',
  imports: [ButtonDirective, CommentForm, Face, Icon],
  host: {
    '[class.divided]': 'rows()',
    '[class.open]': 'open()',
    '[class.request]': '!!reply()',
    '(mousedown)': 'keepCaret($event)',
  },
  template: `
    @if (open() || may() === 'write') {
      <span class="face"><app-face [person]="person()" [size]="24" decorative /></span>
      @if (reply(); as to) {
        <!-- On a live customer's request: two named modes, the internal note first and by default (Customer Service design, "Words"). -->
        <div class="modes span">
          <div class="wl-segmented" role="group" aria-label="Write as" i18n-aria-label>
            <button
              type="button"
              appButton="ghost"
              size="sm"
              [attr.aria-pressed]="mode() === 'note'"
              [disabled]="sending()"
              (click)="pick('note')"
            >
              <app-icon name="lock" [size]="12" /><ng-container i18n>Internal note</ng-container>
            </button>
            <button
              type="button"
              appButton="ghost"
              size="sm"
              [attr.aria-pressed]="mode() === 'reply'"
              [disabled]="sending()"
              (click)="pick('reply')"
            >
              <app-icon name="mail" [size]="12" /><ng-container i18n
                >Reply to customer</ng-container
              >
            </button>
          </div>
        </div>
        @if (mode() === 'reply') {
          <p class="to span">
            <app-icon name="mail" [size]="14" />
            @if (!to.people) {
              <span i18n
                >Everyone at <b>{{ to.company }}</b> sees it in the portal.</span
              >
            } @else if (to.one) {
              <span i18n
                ><b>{{ to.people }}</b> gets it by email: they opened the request or wrote on it.
                Everyone at <b>{{ to.company }}</b> sees it in the portal.</span
              >
            } @else {
              <span i18n
                ><b>{{ to.people }}</b> get it by email: they opened the request or wrote on it.
                Everyone at <b>{{ to.company }}</b> sees it in the portal.</span
              >
            }
          </p>
        }
      }
      <div class="field span">
        <span class="fill" aria-hidden="true"></span>
        @if (open()) {
          <!-- A form of its own per mode: each starts from that mode's draft under that mode's name, and what the other mode's editor writes as it goes is never taken (B1). -->
          @for (shown of [mode()]; track shown) {
            <app-comment-form
              #form
              [label]="text().label"
              [action]="text().send"
              [busyLabel]="text().sending"
              [placeholderText]="text().placeholder"
              [note]="text().note"
              [tone]="replying() || !reply() ? 'accent' : 'ink'"
              [shortcut]="!replying()"
              [mentions]="!replying()"
              [value]="draft()"
              [busy]="sending()"
              [restored]="restored()"
              [status]="status()"
              [readOnly]="readOnly()"
              [target]="'comment'"
              (valueChange)="shown === mode() && typed.emit($event)"
              (act)="send.emit()"
              (cancelled)="cancelled.emit()"
              (escaped)="escaped.emit()"
            />
          }
        } @else {
          <button
            #write
            type="button"
            class="write"
            (pointerenter)="preload()"
            (focus)="preload()"
            (click)="press($event)"
            (keydown)="key($event)"
          >
            @if (reply()) {
              <span #words>{{ text().placeholder }}</span>
            } @else if (first()) {
              <span #words i18n>Write the first comment</span>
            } @else {
              <span #words i18n>Write a comment</span>
            }
            @if (kept()) {
              &ngsp;<span class="kept"
                ><app-icon name="clock" [size]="12" /><ng-container i18n
                  >Draft kept</ng-container
                ></span
              >
            }
          </button>
        }
      </div>
    } @else {
      <span class="lock"><app-icon name="lock" [size]="16" /></span>
      <p class="read-only span">{{ line() }}</p>
    }
  `,
  styles: `
    /* A row of the list's grid (ui/molecules/entries.css), above the list: the face column, then the body and time columns as one. The inset is the card's; the fallbacks hold on a card with no list yet. */
    :host {
      position: relative;
      display: grid;
      grid-template-columns: var(--space-24) minmax(0, 1fr) auto;
      column-gap: var(--space-12);
      padding: var(--space-14) var(--entries-inset, var(--space-20));
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    :host(.divided)::after {
      --composer-rule: 1px; /* the rows' hairline (entries.css) */
      content: '';
      position: absolute;
      inset-block-end: 0;
      inset-inline: var(--entries-inset, var(--space-20));
      block-size: var(--composer-rule);
      background: var(--hairline2);
    }
    .span {
      grid-column: 2 / -1;
      min-inline-size: 0;
    }
    /* The face as a comment row draws it while writing; centred on the closed field (variant A: it rises 8 px to the toolbar's line as the form opens). */
    .face {
      display: flex;
      align-self: center;
      inline-size: max-content;
      border-radius: var(--radius-round);
      box-shadow: var(--ring-edge);
    }
    :host(.open) .face {
      align-self: start;
      margin-block-start: calc(-1 * var(--space-2));
    }
    .field {
      position: relative;
    }
    /* The modes on the face's line, the reply's line under them, the field under both (Customer Service prototype, screen 8). */
    .modes {
      display: flex;
      align-items: center;
      min-inline-size: 0;
      min-block-size: var(--control-md);
    }
    /* The two modes on one line, never wrapped inside their outline; under 640 the composer of a request gives them the face's column (below). */
    .modes .wl-segmented {
      flex-wrap: nowrap;
      max-inline-size: 100%;
      white-space: nowrap;
    }
    .modes button {
      gap: var(--space-6);
    }
    .to,
    .modes + .field,
    .to + .field {
      margin-block-start: var(--space-10);
    }
    .to {
      display: flex;
      gap: var(--space-8);
      margin-block-end: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .to app-icon {
      flex: none;
      margin-block-start: var(--space-2);
      color: var(--text3);
    }
    .to b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    /* Closed, a quiet field (comments design "The composer", variant A): a soft fill with no ring, 8 px into the gutter so its words sit on the rows' text column, its right edge the time's. A second field look, on purpose: a ring would be a box inside the card's box. Opening fades it where it is. */
    .fill {
      position: absolute;
      inset-block-start: 0;
      inset-inline: calc(-1 * var(--space-8)) 0;
      block-size: var(--control-lg);
      border-radius: var(--radius-field);
      background: var(--composer-fill);
      pointer-events: none;
      transition:
        opacity var(--dur-fast) var(--curve-out),
        background-color var(--dur-fast) var(--curve-out);
    }
    :host(.open) .fill {
      opacity: 0;
    }
    /* Only the field answers the pointer, not the face or the row's padding. */
    .field:has(> .write:hover) .fill {
      background: var(--composer-fill-hover);
    }
    .write {
      position: relative;
      display: flex;
      align-items: center;
      box-sizing: border-box;
      inline-size: calc(100% + var(--space-8));
      block-size: var(--control-lg);
      margin-inline-start: calc(-1 * var(--space-8));
      padding: 0 var(--space-12) 0 var(--space-8);
      border: 0;
      border-radius: var(--radius-field);
      background: none;
      font: inherit;
      color: var(--text3);
      text-align: start;
      cursor: text;
      transition: color var(--dur-fast) var(--curve-out);
    }
    .write:hover {
      color: var(--text2);
    }
    /* "Draft kept" at the field's end, the restored line's look (editor-foot.ts). */
    .kept {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      margin-inline-start: auto;
      padding-inline-start: var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      white-space: nowrap;
    }
    /* The ring on the field's own edge: at the usual offset it would touch the face. */
    .write:focus-visible {
      outline-offset: 0;
    }
    /* Closing: the words come back in place with the fill, no slide, so the ring is never drawn round a field whose words are still travelling. */
    .write.back {
      animation: wl-fade-in var(--dur-fast) var(--curve-out) both;
    }
    /* Opening keeps one surface: the toolbar's room enters after the fill has begun to fade, the tools fade in on it when the editor arrives, the foot last (description-field.ts, editor.css and comment-form.ts read these). */
    :host {
      --editor-room-enter: wl-enter var(--dur-base) var(--curve-out) calc(2 * var(--dur-stagger))
        both;
      --editor-tools-enter: wl-fade-in var(--dur-base) var(--curve-out) both;
      --editor-foot-enter: wl-enter var(--dur-base) var(--curve-out) calc(3 * var(--dur-stagger))
        both;
    }
    /* Reduced motion: instant, and no first frame drawn half-way (a 0.01 ms animation still paints its start). */
    @media (prefers-reduced-motion: reduce) {
      :host {
        --editor-room-enter: none;
        --editor-tools-enter: none;
        --editor-foot-enter: none;
      }
      .fill,
      .write {
        transition: none;
        animation: none;
      }
    }
    /* The lock and the line centred on each other in the row's 20 px line. */
    .lock {
      display: flex;
      align-self: center;
      justify-content: center;
      color: var(--text3);
    }
    .read-only {
      align-self: center;
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    @media (width < 640px) {
      :host {
        grid-template-columns: var(--space-24) minmax(0, 1fr);
        padding-inline: var(--entries-inset, var(--space-16));
      }
      :host(.divided)::after {
        inset-inline: var(--entries-inset, var(--space-16));
      }
      /* On a request the composer takes the whole width, without the face, so both modes stand on one line (Customer Service prototype, screen 8 at 390). */
      :host(.request) .face {
        display: none;
      }
      :host(.request) .span {
        grid-column: 1 / -1;
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      :host {
        grid-template-columns: var(--space-24) minmax(0, 1fr);
        padding-inline: var(--entries-inset, var(--space-16));
      }
      :host(.divided)::after {
        inset-inline: var(--entries-inset, var(--space-16));
      }
      /* On a request the composer takes the whole width, without the face, so both modes stand on one line (Customer Service prototype, screen 8 at 390). */
      :host(.request) .face {
        display: none;
      }
      :host(.request) .span {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class CommentComposer {
  readonly person = input.required<PersonRef>();
  /** May this person comment, and if not, why (a Viewer, an archived project). */
  readonly may = input.required<'write' | 'viewer' | 'archived'>();
  readonly projectName = input.required<string>();
  readonly open = input(false);
  readonly draft = input('');
  readonly restored = input(false);
  /** A draft Escape closed waits for Write a comment: "Draft kept" on the closed field. */
  readonly kept = input(false);
  readonly sending = input(false);
  readonly status = input<string | null>(null);
  readonly readOnly = input(false);
  /** The list below has a row: the hairline under the composer shows. */
  readonly rows = input(false);
  /** The issue has no comment yet: the closed field asks for the first one (empty-states take A). */
  readonly first = input(false);
  /** On a live customer's request, who a reply goes to: the composer offers Reply to customer beside the internal note. Null elsewhere. */
  readonly reply = input<ReplyTo | null>(null);
  readonly mode = input<'note' | 'reply'>('note');
  readonly modeChange = output<'note' | 'reply'>();
  protected readonly replying = computed(() => !!this.reply() && this.mode() === 'reply');
  /** The form's words by mode: the plain comment's off a request; an internal note's, or a reply's naming who gets it (the one orange on the page). */
  protected readonly text = computed(() => {
    const reply = this.reply();
    if (!reply)
      return {
        label: LABEL,
        send: SEND,
        sending: SENDING,
        placeholder: PLACEHOLDER,
        note: null as string | null,
      };
    if (this.mode() === 'reply')
      return {
        label: $localize`Reply to customer`,
        send: $localize`Send to ${reply.first}:name:`,
        sending: $localize`Sending the reply…`,
        placeholder: $localize`Write a reply to the customer`,
        note: $localize`Mentions work in notes only.`,
      };
    return {
      label: $localize`Internal note`,
      send: SEND,
      sending: SENDING,
      placeholder: $localize`Write an internal note`,
      note: $localize`Only the team sees this`,
    };
  });
  readonly opened = output();
  readonly typed = output<string>();
  readonly send = output();
  /** Cancel, or Close when read-only. */
  readonly cancelled = output();
  /** Escape: close, keeping the draft. */
  readonly escaped = output();
  private readonly load = inject(DESCRIPTION_EDITOR);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly write = viewChild<ElementRef<HTMLButtonElement>>('write');
  private readonly words = viewChild<ElementRef<HTMLElement>>('words');
  private readonly form = viewChild<CommentForm>('form');
  private preloaded = false;
  /** Where and when the click that opened the form was. */
  private openedBy: { x: number; y: number; at: number } | null = null;

  constructor() {
    // The second click of a double click on the closed field lands on the toolbar that has just opened under it: not a tool. Captured, so the tool's own handler never sees it.
    this.host.addEventListener(
      'click',
      (event: MouseEvent) => {
        const by = this.openedBy;
        if (
          by &&
          (event.target as Element).closest?.('app-description-toolbar') &&
          performance.now() - by.at < DOUBLE_CLICK_MS &&
          Math.hypot(event.clientX - by.x, event.clientY - by.y) < DOUBLE_CLICK_PX
        ) {
          event.stopPropagation();
          event.preventDefault();
        }
      },
      { capture: true },
    );
  }

  /** Internal note or Reply to customer: what the open editor holds is written to the mode it was typed in first, then the mode changes. */
  protected pick(mode: 'note' | 'reply'): void {
    if (mode === this.mode()) return;
    this.form()?.flush();
    this.modeChange.emit(mode);
  }

  /** The collapsed button: after a send or a cancel. */
  focusButton(): void {
    this.write()?.nativeElement.focus();
  }

  /** The caret at the end of the opened form's text. */
  focusForm(): void {
    this.form()?.focusEnd();
  }

  /** The page's issue, where a page provides it: on an idea the line says the board's words (ideas design, "On the board"), as the Ideas list's reader line does. */
  private readonly issueStore = inject(IssueStore, { optional: true });

  protected line(): string {
    const project = this.projectName();
    if (this.may() === 'archived')
      return $localize`${project}:project: is archived. Its comments can be read, not changed.`;
    return this.issueStore?.issue()?.projectKind === 'ideas'
      ? $localize`You can read ${project}:project:. Anyone on the board can add you to comment.`
      : $localize`You can read ${project}:project:. Members can comment.`;
  }

  /** Where the face and the words stand, from the row's own corner (the page may scroll as focus moves): taken by the Activity card before the composer opens or closes. */
  place(): ComposerPlace {
    const corner = this.host.getBoundingClientRect();
    const at = (el: Element | null | undefined) => {
      const box = el?.getBoundingClientRect();
      return box ? { x: box.left - corner.left, y: box.top - corner.top } : null;
    };
    return { face: at(this.host.querySelector('.face')), words: at(this.words()?.nativeElement) };
  }

  /** Once the composer has been drawn open or closed: the face slides from where it stood; opening, the field slides so the words go straight down to where the caret is; closing, the field's words fade back in place. Not called under reduced motion. */
  settle(from: ComposerPlace): void {
    const corner = this.host.getBoundingClientRect();
    slide(this.host.querySelector<HTMLElement>('.face'), from.face, corner);
    const field = this.host.querySelector<HTMLElement>('app-description-field');
    const text = field?.querySelector<HTMLElement>('textarea, [contenteditable]');
    if (field && text && from.words) {
      // The first line's box, where the words of the closed field stood.
      const style = getComputedStyle(text);
      const lead =
        (parseFloat(style.lineHeight) - parseFloat(getComputedStyle(this.host).lineHeight)) / 2 ||
        0;
      slide(field, from.words, corner, text, parseFloat(style.paddingTop) + lead || 0);
    }
    const write = this.write()?.nativeElement;
    if (write) {
      write.classList.add('back');
      write.addEventListener('animationend', () => write.classList.remove('back'), { once: true });
    }
  }

  /** A press on the click's own task: where it was, for the toolbar that opens under it. */
  protected press(event: MouseEvent): void {
    this.openedBy = event.detail
      ? { x: event.clientX, y: event.clientY, at: performance.now() }
      : null;
    this.opened.emit();
  }

  /** A printed key on the closed field opens it, and the page moves the caret there in this key's own task, so the key is typed into the composer; the page's letter shortcuts (E, C) never see it. Space and Enter stay the button's press. */
  protected key(event: KeyboardEvent): void {
    if (
      event.key.length !== 1 ||
      event.key === ' ' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.isComposing
    )
      return;
    event.stopPropagation();
    this.openedBy = null;
    this.opened.emit();
  }

  /** A press on the open composer's own surface (its padding, the face) keeps the caret where it is. */
  protected keepCaret(event: MouseEvent): void {
    const target = event.target as Element;
    if (this.open() && (target === this.host || target.closest('.face'))) event.preventDefault();
  }

  /** Starts the editor's chunk while the person reaches for the button, as the command menu's field does; a failure is the field's to show once it is opened. */
  protected preload(): void {
    if (this.preloaded) return;
    this.preloaded = true;
    this.load().catch(() => undefined);
  }
}
