import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { CommandRow, type CommandRowView } from '../atoms/command-row';
import { Icon } from '../atoms/icon';
import { IssueKey } from '../atoms/issue-key';
import { KeyCap } from '../atoms/key-cap';

export type { CommandGlyph, CommandRowKind, CommandRowView } from '../atoms/command-row';

export interface CommandGroupView {
  id: string;
  /** Empty for a group with no label of its own (a confirm's two choices). */
  label: string;
  /** The issue group's key, drawn in the mono face before `label`. */
  labelKey?: string;
  rows: readonly CommandRowView[];
}
export interface CommandPanelView {
  /** Empty at the root. */
  crumbs: readonly string[];
  /** "Search or jump to", "Move DSP-14 to: Pick a status". */
  fieldLabel: string;
  placeholder: string;
  query: string;
  groups: readonly CommandGroupView[];
  selected: string | null;
  /** `later`: it fades in after --delay-busy, so a short wait never flashes it ("Searching…"). */
  message: { text: string; detail?: string; later?: boolean } | null;
  scope: string;
  enterVerb: 'open' | 'next step' | 'choose' | 'run' | 'close' | null;
  escapeVerb: 'back' | 'clear' | 'close';
  /** The height in px the list keeps as its minimum (see "List height"); 0 for none. */
  listMin: number;
  /** A step entering: which side it slides from. */
  slide: 'forward' | 'back' | null;
  busy: boolean;
}

let panels = 0;

/** The command menu's card (design 2026-11-24, "The panel"; `overlays.html` .cmdk): the input row (the search icon, or Back and the flat breadcrumb in a step; the field, whose focus is the caret alone; the Esc cap, or Close on narrow or touch screens), the message, the listbox of labelled groups with the one highlight under the rows, and the footer's hints and scope note. Presentational: it draws `view` and tells what happened; the container owns every key, the selection and the list's height. Its width comes from its container, up to `--command-width`; its place on the screen is the container's. */
@Component({
  selector: 'app-command-panel',
  imports: [CommandRow, Icon, IssueKey, KeyCap],
  host: {
    class: 'wl-command-menu',
    '(pointerdown)': 'hold($event)',
    '(mousedown)': 'hold($event)',
  },
  templateUrl: './command-panel.html',
  styleUrl: './command-panel.css',
})
export class CommandPanel {
  readonly view = input.required<CommandPanelView>();
  /** Every input event, with the raw value. */
  readonly typed = output<string>();
  /** A keydown in the field; the container decides what it means. */
  readonly keys = output<KeyboardEvent>();
  /** A click or tap on an option that is not locked. */
  readonly choose = output<string>();
  /** The pointer really moved over an option that is not locked. */
  readonly point = output<string>();
  readonly back = output<void>();
  /** Close. */
  readonly dismiss = output<void>();

  protected readonly uid = `wl-command-${panels++}`;
  /** A step is a new view element, so it slides in. Tracked by its key, not by identity: a whole new view is the point. */
  protected readonly views = computed(() => [{ key: this.view().crumbs.join('›') }]);
  /** A row the arrows can reach: without one (a miss, the wait, only locked options) the footer drops "move". */
  protected readonly movable = computed(() =>
    this.view().groups.some((group) => group.rows.some((row) => !row.locked)),
  );
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');

  /** The selection the highlight was last placed on, and the highlight element it was placed with. */
  private shown: { selected: string | null; at: HTMLElement | null } | null = null;

  constructor() {
    // An effect that places the highlight after the next render, not `afterRenderEffect`: esbuild puts every part of @angular/core that any chunk uses into the main chunk, and `afterRenderEffect` alone cost the initial bundle 1.9 kB.
    const injector = inject(Injector);
    effect(() => {
      this.view();
      afterNextRender({ write: () => this.place() }, { injector });
    });
    // A face that loads after the first placing changes the rows' offsets (the issue key's mono face in a group label): place it again then.
    afterNextRender({ read: () => void document.fonts?.ready.then(() => this.place()) });
  }

  /** Moves the highlight under the selected option, and scrolls a newly selected one into view. */
  private place(): void {
    const view = this.view();
    const list = this.list().nativeElement;
    const option = view.selected ? document.getElementById(this.optionId(view.selected)) : null;
    const highlight = list.querySelector<HTMLElement>('.highlight');
    const shown = this.shown;
    if (option && highlight) {
      const y = `translateY(${option.offsetTop}px)`;
      if (shown?.at === highlight && shown.selected !== null) highlight.style.transform = y;
      else {
        // A highlight that just appeared jumps to its row: it slides only from one row to another.
        highlight.style.transition = 'none';
        highlight.style.transform = y;
        void highlight.offsetHeight;
        highlight.style.transition = '';
      }
    }
    if (shown && option && shown.selected !== view.selected) this.reveal(list, option);
    this.shown = { selected: view.selected, at: highlight };
  }

  /** `text`: the level shown changed, so the field takes its text at once, not at the next render: a key typed right after Enter or Escape starts the new level's text instead of joining the old. (The `[value]` binding alone misses it when the old text was typed after the last render, as its last bound value already equals the new one.) */
  focusField(text?: string): void {
    const field = this.field().nativeElement;
    if (text !== undefined) field.value = text;
    field.focus();
  }

  /** The list's rendered content height, for the container's height rule ("List height"). */
  contentHeight(): number {
    return this.list().nativeElement.scrollHeight;
  }

  protected optionId(id: string): string {
    return `${this.uid}-option-${id}`;
  }

  protected groupId(id: string): string {
    return `${this.uid}-group-${id}`;
  }

  protected pick(row: CommandRowView): void {
    if (!row.locked) this.choose.emit(row.id);
  }

  protected moved(event: PointerEvent, row: CommandRowView): void {
    if (!row.locked && (event.movementX !== 0 || event.movementY !== 0)) this.point.emit(row.id);
  }

  /** A press anywhere in the card but the field and its buttons never takes focus from the field: on pointerdown, as the design says, and on mousedown, whose default is what moves focus in Chrome. */
  protected hold(event: Event): void {
    if (!(event.target as Element).closest('input, button')) event.preventDefault();
  }

  /** Scrolls the list itself, never the page, so the option is in sight, with its group's label when it is the group's first. */
  private reveal(list: HTMLElement, option: HTMLElement): void {
    const offset = (option.offsetParent as HTMLElement | null)?.offsetTop ?? 0;
    const group = option.parentElement;
    const first = group?.querySelector('[role="option"]') === option;
    const top = offset + (first && group ? group.offsetTop : option.offsetTop);
    const bottom = offset + option.offsetTop + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }
}
