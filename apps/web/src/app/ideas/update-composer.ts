import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import type { IdeaHealth } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Health } from '../ui/atoms/health';
import { KeyCap } from '../ui/atoms/key-cap';

/** An update's sentence holds at most this many characters (ideas design, "The body"). */
const LIMIT = 2000;
const HEALTHS: readonly IdeaHealth[] = ['on_track', 'at_risk', 'off_track'];
let composers = 0;

/** What the composer sends: the health now and the sentence, trimmed ('' for a health alone). */
export interface UpdateDraft {
  health: IdeaHealth;
  body: string;
}

/**
 * The status update's composer (ideas design, "The web: the composer"; the prototype's `.comp.inrow`), presentational: the three healths as a radio group named "Health" on one line, drawn by the health atom, the idea's current one picked (none with no update yet); a plain `textarea` in the app's input look, its focus the caret alone, growing to four lines, where Enter posts and Shift+Enter breaks a line; then "Post ↵" and "Cancel Esc". Enter or Post emits the draft, unless no health is picked ("Pick a health first", focus to the first health), nothing is new (the same health and no sentence) or the sentence is over 2,000 characters; each reason is said under the field, as a refusal the row passes in is. While `busy` the field is read-only, never disabled, so focus and the text stay. Escape or Cancel emits `cancelled`. It fades in (opacity only, at once under reduced motion through the duration tokens); the caret is in the field from the start.
 */
@Component({
  selector: 'app-update-composer',
  imports: [ButtonDirective, Health, KeyCap],
  template: `
    <div class="healths" role="radiogroup" [attr.aria-label]="healthName">
      @for (each of healths; track each) {
        <label [class.picked]="health() === each">
          <input
            type="radio"
            [name]="groupName"
            [value]="each"
            [checked]="health() === each"
            (change)="pick(each)"
            (keydown.enter)="$event.preventDefault(); post()"
            (keydown.escape)="$event.preventDefault(); cancelled.emit()"
          />
          <app-health [health]="each" />
        </label>
      }
    </div>
    <textarea
      rows="1"
      autocomplete="off"
      [attr.aria-label]="fieldName()"
      [placeholder]="placeholder"
      [readOnly]="busy()"
      [value]="text()"
      (input)="write($any($event.target).value)"
      (keydown)="key($event)"
    ></textarea>
    @if (why(); as why) {
      <p class="why" [attr.role]="refusal() ? 'alert' : 'status'">{{ why }}</p>
    }
    <div class="acts">
      <button
        type="button"
        appButton="line"
        size="sm"
        class="post"
        [busy]="busy()"
        [attr.aria-keyshortcuts]="'Enter'"
        (click)="post()"
      >
        <ng-container i18n>Post</ng-container><app-key-cap bare [key]="'↵'" />
      </button>
      @if (!standing()) {
        <button
          type="button"
          appButton="ghost"
          size="sm"
          class="cancel"
          [attr.aria-keyshortcuts]="'Escape'"
          (click)="cancelled.emit()"
        >
          <ng-container i18n>Cancel</ng-container><app-key-cap bare [key]="'Esc'" />
        </button>
      }
    </div>
  `,
  styles: `
    /* The prototype's .comp.inrow: 8 px under the line holding Update; the healths' pills 28 high, 4 apart, 8 over the field; the field 36 high in 14/20; the actions 8 under it. */
    :host {
      --composer-gap: var(--space-8);
      --pill-pad: 0 var(--space-10) 0 var(--space-8);
      --field-height: 36px;
      --field-lines: 4;
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      margin-block-start: var(--composer-gap);
      animation: wl-fade-in var(--dur-base) var(--curve-out) both;
    }
    .healths {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      margin-block-end: var(--composer-gap);
    }
    label {
      position: relative;
      display: inline-flex;
      align-items: center;
      block-size: var(--control-sm);
      padding: var(--pill-pad);
      border-radius: var(--radius-pill);
      font-size: var(--fs-small);
      line-height: var(--lh-body);
      cursor: pointer;
      transition: var(--transition-colors);
    }
    label:hover {
      background: var(--hover);
    }
    /* A choice, not a state: the dial carries the health, the word reads as the prototype's choices do (--text2 at 550, --text once picked), so it holds its contrast on the picked fill. */
    label app-health {
      color: var(--text2);
      font-weight: calc((var(--fw-medium) + var(--fw-semibold)) / 2);
    }
    label.picked app-health {
      color: var(--text);
    }
    label.picked {
      background: var(--lane);
      box-shadow: var(--ring-control);
    }
    label:has(input:focus-visible) {
      outline: var(--focus-ring);
      outline-offset: var(--space-2);
    }
    input {
      position: absolute;
      inset: 0;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }
    /* The app's input edge, never a ring for focus: the caret says where one writes. Four lines at most, then it scrolls. */
    textarea {
      box-sizing: border-box;
      display: block;
      inline-size: 100%;
      min-block-size: var(--field-height);
      max-block-size: calc(var(--field-lines) * var(--lh-body) + 2 * var(--space-8));
      margin: 0;
      padding: var(--space-8) var(--space-10);
      border: 0;
      border-radius: var(--radius-md);
      background: var(--field);
      box-shadow: var(--ring-hairline);
      outline: none;
      caret-color: var(--accent);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      field-sizing: content;
      resize: none;
    }
    textarea::placeholder {
      color: var(--text3);
      opacity: 1;
    }
    .why {
      margin: var(--space-6) 0 0;
      font-size: var(--fs-caption);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .why[role='alert'] {
      color: var(--danger-text);
    }
    .acts {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      margin-block-start: var(--composer-gap);
    }
    .acts button {
      gap: var(--space-6);
    }
    /* While Post waits, its spinner stands alone: the key cap goes with the word. */
    .post[aria-busy='true'] app-key-cap {
      visibility: hidden;
    }
    /* Cancel is the quiet way out, as the prototype draws it: the small size in --text3. */
    .cancel {
      font-size: calc((var(--fs-caption) + var(--fs-small)) / 2);
      font-weight: var(--fw-regular);
      color: var(--text3);
    }
    .cancel:hover {
      color: var(--text);
    }
    @media (width < 640px) {
      :host {
        --pill-pad: 0 var(--space-8) 0 var(--space-6);
      }
    }
    /* No keys to press on a touch screen: the key caps go, as the prototype's do. */
    @media (hover: none) {
      .acts app-key-cap {
        display: none;
      }
    }
  `,
})
export class UpdateComposer {
  /** Always open at the head of the idea's page's Status updates: no Cancel, and the caret only where the person asks for it. */
  readonly standing = input(false);
  /** The idea's title, for the field's name. */
  readonly subject = input.required<string>();
  /** The idea's health now, picked at first; null while it has no update. */
  readonly current = input<IdeaHealth | null>(null);
  /** The post is on its way. */
  readonly busy = input(false);
  /** Why the server refused the post, said under the field; the text stays. */
  readonly refusal = input<string | null>(null);
  /** A draft to start from, its health and its sentence: the styleguide's sample of a composer written in; null starts from the idea's health and an empty field. */
  readonly draft = input<UpdateDraft | null>(null);
  /** The caret goes in the field when it is drawn: true when a press opened it; false for a sample drawn with others (the styleguide), which must not take the page's focus. */
  readonly takesFocus = input(true);
  readonly posted = output<UpdateDraft>();
  readonly cancelled = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly healths = HEALTHS;
  protected readonly groupName = `wl-update-health-${++composers}`;
  protected readonly healthName = $localize`Health`;
  protected readonly placeholder = $localize`What changed? Or only a new health.`;
  protected readonly fieldName = computed(
    () => $localize`What changed, for the update on ${this.subject()}:title:`,
  );
  protected readonly health = linkedSignal(() => this.draft()?.health ?? this.current());
  protected readonly text = linkedSignal(() => this.draft()?.body ?? '');
  /** Why Enter did not post, until the next change. */
  private readonly own = signal<string | null>(null);
  protected readonly why = computed(() => this.refusal() ?? this.own());

  constructor() {
    afterNextRender(() => {
      if (this.takesFocus() && !this.standing()) this.focus();
    });
  }

  /** The caret in the field. */
  focus(): void {
    this.host.querySelector('textarea')?.focus();
  }

  protected pick(health: IdeaHealth): void {
    this.health.set(health);
    this.own.set(null);
  }

  protected write(text: string): void {
    this.text.set(text);
    this.own.set(null);
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelled.emit();
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.post();
  }

  protected post(): void {
    if (this.busy()) return;
    const health = this.health();
    const body = this.text().trim();
    if (health === null) {
      this.own.set($localize`Pick a health first`);
      this.host.querySelector<HTMLInputElement>('input[type="radio"]')?.focus();
      return;
    }
    if (body.length > LIMIT) {
      this.own.set($localize`An update holds up to 2,000 characters. Shorten it to post.`);
      return;
    }
    if (body === '' && health === this.current()) {
      this.own.set($localize`Nothing new to post yet: pick another health, or write a sentence.`);
      return;
    }
    this.posted.emit({ health, body });
  }
}
