import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { IssueLink, IssueListItem, LinkAs, ProjectListItem } from '@wilco/contracts';
import { RECENT_SHOWN, type RecentIssue } from '../commands/recent-issues';
import { mayWork } from '../session/project-role';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { KeyCap } from '../ui/atoms/key-cap';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import {
  PILL_ORDER,
  PILL_WORDS,
  REASON_ARCHIVED,
  REASON_READ_ONLY,
  REASON_SELF,
  nothingMatches,
  reasonLinked,
  reasonNote,
  type PickReason,
} from './link-words';

interface Option {
  key: string;
  title: string;
  status: { name: string; color: string };
  reason: PickReason | null;
  why: string | null;
}

let pickers = 0;

/** The picker at the foot of the links card (links design "The picker"; presentational, plan decision 23: the page's `LinkSearch` gives it `results` and `searching`). From the top: the wording as five pills of one radio group (`.wl-choice`: the chosen segment's look without the group's ring), the find field (focus is the caret alone, as the command panel's), the results as a listbox on the card's subgrid, the note line (the one live region) and the key hints. With nothing typed it lists the recent issues. A result is marked from what the page holds: dropped when its project is not in `projects`, else refused, after the linkable ones, as this issue, already linked, in an archived project or one the person only reads; while `projects` is null only the first two marks are known and the server checks the rest on Enter. */
@Component({
  selector: 'app-link-picker',
  // A press on an option or a wording, delegated: the options are not focusable (the field keeps focus through aria-activedescendant), so a press never takes focus from it.
  host: { '(mousedown)': 'press($event)', '(click)': 'press($event)' },
  imports: [Icon, IssueKey, KeyCap, StatusGlyph],
  template: `
    @if (pills()) {
      <fieldset class="wl-choice wording">
        <legend i18n>This issue</legend>
        @for (choice of order; track choice) {
          <label class="wl-btn wl-btn--ghost wl-btn--sm"
            ><input
              class="tw:sr-only"
              type="radio"
              [name]="uid + '-as'"
              [value]="choice"
              [checked]="wording() === choice"
              (change)="wording.set(choice)"
            />{{ words[choice] }}</label
          >
        }
      </fieldset>
    }
    <div class="find">
      <app-icon name="search" />
      <input
        #field
        type="text"
        role="combobox"
        autocomplete="off"
        spellcheck="false"
        [attr.aria-autocomplete]="'list'"
        [attr.aria-label]="label()"
        [placeholder]="placeholder()"
        [attr.aria-controls]="uid + '-list'"
        [attr.aria-expanded]="options().length > 0"
        [attr.aria-activedescendant]="options().length ? uid + '-' + active() : null"
        [value]="text()"
        (input)="typed($event)"
        (keydown)="key($event)"
      />
    </div>
    <ul
      class="results"
      role="listbox"
      aria-label="Issues"
      i18n-aria-label
      [id]="uid + '-list'"
      [attr.aria-busy]="busy() ? 'true' : null"
      [hidden]="!options().length"
    >
      @for (option of options(); track option.key) {
        <li
          role="option"
          [id]="uid + '-' + $index"
          [attr.aria-selected]="$index === active()"
          [attr.aria-disabled]="option.reason ? 'true' : null"
          [class.refused]="option.reason"
          [attr.data-option]="$index"
        >
          <app-status-glyph [color]="option.status.color" />
          <app-issue-key size="sm" [key]="option.key" />
          <!-- The title and the reason in one cell from the title's track to the row's end, so the reason never widens the card's shared tracks (an item over the 1fr track sizes no auto track) and the rows above stay still. -->
          <span class="text"
            ><span class="title"
              >{{ option.title }}<span class="tw:sr-only">, {{ option.status.name }}</span></span
            >
            @if (option.why; as why) {
              <span class="reason">{{ why }}</span>
            }
          </span>
        </li>
      }
    </ul>
    <p class="note" [attr.aria-live]="'polite'">{{ noteText() }}</p>
    <p class="hints" aria-hidden="true">
      <span class="hint"
        ><app-key-cap [key]="'↑'" /><app-key-cap [key]="'↓'" /><span
          i18n="key hint in the link picker"
          >pick</span
        ></span
      >
      <span class="hint"
        ><app-key-cap [key]="'↵'" /><span>{{ verb() }}</span></span
      >
      <span class="hint"
        ><app-key-cap [key]="'Esc'" /><span i18n="key hint in the link picker">close</span></span
      >
    </p>
  `,
  styles: `
    :host,
    .results,
    li {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
    }
    /* As a link row: across the card's inset padding, its cells on the card's tracks. */
    :host {
      margin-inline: calc(-1 * var(--entries-inset)) calc(-1 * var(--space-12));
      padding: var(--space-8) var(--space-12) var(--space-6) var(--entries-inset);
    }
    .wording,
    .find,
    .note,
    .hints {
      grid-column: 1 / -1;
    }
    /* The legend on the pills' line; the first word lines up with the rows' glyphs. */
    .wording {
      margin: 0 0 var(--space-4) calc(-1 * var(--space-8));
      padding: 0;
      border: 0;
      min-inline-size: 0;
    }
    legend {
      float: inline-start;
      padding-inline: var(--space-8) var(--space-6);
      color: var(--text3);
    }
    .find {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      block-size: var(--control-xl);
      color: var(--text3);
    }
    input[role='combobox'] {
      flex: 1;
      align-self: stretch;
      min-inline-size: 0;
      padding: 0;
      border: 0;
      outline: 0;
      background: none;
      font: inherit;
      color: var(--text);
      caret-color: var(--accent);
    }
    input::placeholder {
      color: var(--text3);
    }
    .results {
      margin: 0 0 var(--space-4);
      padding: 0;
      list-style: none;
    }
    li {
      align-items: center;
      min-block-size: var(--control-lg);
      margin-inline-start: calc(-1 * var(--space-8));
      padding: var(--space-4) var(--space-8);
      border-radius: var(--radius-md);
      cursor: pointer;
    }
    li:hover {
      background: var(--hover);
    }
    li[aria-selected='true'] {
      background: var(--press);
    }
    /* A refused result: its key and title quiet, no answer to the pointer. */
    .refused {
      --issue-key-number: var(--text3);
      color: var(--text3);
      cursor: default;
    }
    .refused:hover {
      background: none;
    }
    .refused[aria-selected='true'] {
      background: var(--hover);
    }
    /* The title's cell: the title gives way to the reason at its end. */
    .text {
      grid-column: 3 / -1;
      display: flex;
      align-items: baseline;
      gap: var(--space-12);
      min-inline-size: 0;
    }
    /* Positioned, so its hidden status words are clipped with the title, never widening the page. */
    .title {
      position: relative;
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-weight: var(--fw-medium);
    }
    .reason,
    .note,
    .hints {
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .reason {
      white-space: nowrap;
    }
    .note {
      margin: 0 0 var(--space-6);
    }
    .note:empty {
      margin: 0;
    }
    .hints,
    .hint {
      display: flex;
      align-items: center;
      gap: var(--space-12);
      margin: 0;
      padding-block: var(--space-4) var(--space-2);
    }
    .hint {
      gap: var(--space-4);
      padding: 0;
    }
    /* Forced colours drop the fills: the active option keeps a ring, as the command panel keeps its highlight. */
    @media (forced-colors: active) {
      li[aria-selected='true'] {
        outline: var(--focus-ring);
        outline-offset: var(--focus-offset-inset);
      }
    }
    @media (pointer: coarse) {
      .hints {
        display: none;
      }
    }
    @media (width < 640px) {
      .text {
        grid-column: 3;
        flex-direction: column;
        align-items: stretch;
        gap: 0;
      }
      .reason {
        margin-block-start: calc(-1 * var(--space-2));
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .text {
        grid-column: 3;
        flex-direction: column;
        align-items: stretch;
        gap: 0;
      }
      .reason {
        margin-block-start: calc(-1 * var(--space-2));
      }
    }
  `,
})
export class LinkPicker {
  readonly issue = input.required<{ id: string; key: string }>();
  /** The links this issue has: a result already linked is refused with its wording. */
  readonly links = input.required<readonly Pick<IssueLink, 'as' | 'issue'>[]>();
  /** IssueStore.projects(), null until it answers (decision 12). */
  readonly projects = input.required<readonly ProjectListItem[] | null>();
  /** readRecentIssues(person), the first RECENT_SHOWN, given by the page. */
  readonly recent = input.required<readonly RecentIssue[]>();
  /** LinkSearch.results(): null shows `recent`. */
  readonly results = input<readonly IssueListItem[] | null>(null);
  /** LinkSearch.searching(): Enter waits for the answer and acts on its first option. */
  readonly searching = input(false);
  readonly busy = input(false);
  /** A refusal of the last Enter, worded by the page, for the note line. Typing hides it, so the page sets it to null on every `query` and before each link, and a repeated refusal shows again. */
  readonly note = input<string | null>(null);
  readonly wording = model<LinkAs>('blocked_by');
  /** The wording pills; without them every pick is `wording` (Delivered by attaches as `delivered_by`). */
  readonly pills = input(true);
  /** The find field's name and placeholder, and the word of the Enter hint. */
  readonly label = input($localize`Find an issue to link`);
  readonly placeholder = input($localize`Find an issue by key or title`);
  readonly verb = input($localize`:key hint in the link picker:link`);
  readonly query = output<string>();
  readonly pick = output<{ as: LinkAs; key: string }>();
  /** Escape on an empty field ("close" is a DOM event's name, which outputs may not take). */
  readonly dismiss = output();

  protected readonly uid = `wl-link-picker-${++pickers}`;
  protected readonly order = PILL_ORDER;
  protected readonly words = PILL_WORDS;
  protected readonly text = signal('');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  /** An Enter pressed while the search was on its way, waiting for its answer. */
  private readonly held = signal(false);
  /** False from an input event until the next render: until then `results` and `searching` may still be the older text's, so an Enter waits. */
  private readonly settled = signal(true);
  private readonly injector = inject(Injector);

  protected readonly options = computed<Option[]>(() => {
    const projects = this.projects();
    const items = this.results() ?? this.recent().slice(0, RECENT_SHOWN);
    const open: Option[] = [];
    const refused: Option[] = [];
    for (const { key, title, status } of items) {
      const project = projects?.find((one) => one.key === key.slice(0, key.lastIndexOf('-')));
      if (projects && !project) continue;
      const linked = this.links().find((link) => link.issue.key === key);
      const reason: PickReason | null =
        key === this.issue().key
          ? { kind: 'self' }
          : linked
            ? { kind: 'linked', as: linked.as }
            : project?.archivedAt
              ? { kind: 'archived' }
              : project && !mayWork(project)
                ? { kind: 'read_only' }
                : null;
      (reason ? refused : open).push({ key, title, status, reason, why: why(reason) });
    }
    return [...open, ...refused];
  });
  /** The active option's place, back to the first whenever the options change or the text does; the same options read again (a live read of the links or the projects) keep it. */
  protected readonly active = linkedSignal<Option[], number>({
    source: this.options,
    computation: (options, previous) =>
      previous &&
      options.length === previous.source.length &&
      options.every((option, i) => option.key === previous.source[i]?.key)
        ? previous.value
        : 0,
  });
  /** The page's note, until a refused Enter says its reason or the text changes. */
  private readonly said = linkedSignal<string | null>(() => this.note());
  protected readonly noteText = computed(() => {
    const said = this.said();
    if (said) return said;
    const text = this.text().trim();
    return this.results()?.length === 0 && !this.searching() && text.length >= 2
      ? nothingMatches(text)
      : '';
  });

  constructor() {
    effect(() => {
      if (!this.held() || !this.settled() || this.searching()) return;
      this.held.set(false);
      const first = this.options()[0];
      if (first) this.choose(first);
    });
  }

  focusField(): void {
    this.field().nativeElement.focus();
  }

  /** Empties the field after a link, for the next one (the page clears its search itself). */
  clear(): void {
    // Also the field itself: a link answered before the typed text was drawn would leave the binding unchanged.
    this.field().nativeElement.value = '';
    this.text.set('');
    this.held.set(false);
    this.said.set(null);
  }

  protected typed(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.text.set(value);
    this.held.set(false);
    this.said.set(null);
    // New text asks for new options: the highlight starts at the first, where a held Enter acts, even if the answer brings the same options.
    this.active.set(0);
    this.settled.set(false);
    afterNextRender(() => this.settled.set(true), { injector: this.injector });
    this.query.emit(value);
  }

  protected key(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const count = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (count)
          this.active.update((now) => (now + (event.key === 'ArrowDown' ? 1 : -1) + count) % count);
        return;
      case 'Enter': {
        event.preventDefault();
        if (event.repeat || this.busy()) return;
        if (this.searching() || !this.settled()) {
          this.held.set(true);
          return;
        }
        const option = this.options()[this.active()];
        if (option) this.choose(option);
        return;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        // The field itself too, through `clear`: text typed but not yet drawn leaves the binding at "" (flow fix review I3).
        if (this.text()) {
          this.clear();
          this.query.emit('');
        } else {
          this.dismiss.emit();
        }
    }
  }

  protected press(event: MouseEvent): void {
    const target = event.target as Element;
    // A wording pressed with the pointer: the caret stays in the field, so the key typed next is found (flow scan 2026-12-18). Its label would focus its radio; the radio's own click (the arrow keys', and the label's when no point is named) is left to the group.
    const wording = target.tagName === 'INPUT' ? null : target.closest('.wording label');
    if (wording) {
      if (event.type === 'mousedown') event.preventDefault();
      else if (event.detail > 0) {
        event.preventDefault();
        const choice = wording.querySelector('input')?.value as LinkAs | undefined;
        if (choice) this.wording.set(choice);
        this.focusField();
      }
      return;
    }
    const at = target.closest<HTMLElement>('[data-option]')?.dataset['option'];
    if (at === undefined) return;
    event.preventDefault();
    const option = this.options()[Number(at)];
    if (event.type === 'click' && option) this.choose(option);
  }

  private choose(option: Option): void {
    if (this.busy()) return;
    if (option.reason) {
      this.said.set(reasonNote(option.key, option.reason));
      return;
    }
    this.pick.emit({ as: this.wording(), key: option.key });
  }
}

function why(reason: PickReason | null): string | null {
  switch (reason?.kind) {
    case 'self':
      return REASON_SELF;
    case 'linked':
      return reasonLinked(reason.as);
    case 'archived':
      return REASON_ARCHIVED;
    case 'read_only':
      return REASON_READ_ONLY;
    default:
      return null;
  }
}
