import { Component, ElementRef, effect, inject, input, output } from '@angular/core';
import { Extension, type Range } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import { PluginKey } from '@tiptap/pm/state';
import { Suggestion } from '@tiptap/suggestion';
import type { PersonRef, UserListItem } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';

/** A person's name and a typed query compared without case or accents. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The name, from the start of one of its words, starts with what was typed (case and accents ignored); an empty query matches everyone. */
export function matchesName(name: string, query: string): boolean {
  const typed = plain(query);
  if (!typed) return true;
  const whole = plain(name);
  for (let at = 0; at < whole.length; at++)
    if ((at === 0 || /\s/.test(whole[at - 1]!)) && whole.startsWith(typed, at)) return true;
  return false;
}

/** What the picker shows for a query: the readers offered, in order, and the names of at most two people who match but cannot read the project. */
export interface MentionChoices {
  offered: PersonRef[];
  named: string[];
}

/**
 * The picker's rows (For you design, "Mentions", "Writing"): the readers of the issue's project that match, the people in `first` (the assignee, then the issue's writers) at the head in that order, the rest by name; and the organisation's other people who match, are not disabled and cannot read the project, named and never offered (the first two). With nothing typed no one is named.
 */
export function mentionChoices(
  query: string,
  readers: readonly PersonRef[],
  first: readonly string[],
  everyone: readonly Pick<UserListItem, 'id' | 'name' | 'disabledAt'>[],
): MentionChoices {
  const rank = (person: PersonRef) => {
    const at = first.indexOf(person.id);
    return at < 0 ? first.length : at;
  };
  const offered = readers
    .filter((person) => matchesName(person.name, query))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const reading = new Set(readers.map((person) => person.id));
  const named = plain(query).trim()
    ? everyone
        .filter(
          (person) =>
            !reading.has(person.id) && !person.disabledAt && matchesName(person.name, query),
        )
        .map((person) => person.name)
        .sort((a, b) => a.localeCompare(b))
        .slice(0, 2)
    : [];
  return { offered, named };
}

/** A space after a name that matches no reader closes the picker: the typed text up to any space must still name someone, and a space right after the @ names no one. */
export function stillNaming(query: string, readers: readonly PersonRef[]): boolean {
  // "@ " is an @ standing alone, not the start of a name.
  if (/^\s/.test(query)) return false;
  for (let at = 0; at < query.length; at++)
    if (
      /\s/.test(query[at]!) &&
      !readers.some((person) => matchesName(person.name, query.slice(0, at)))
    )
      return false;
  return true;
}

export const MENTION_PICKER = new PluginKey('mentionPicker');

/** What the editor does with the picker: whether @ may open it here, whether the text typed after it still names a reader, and what to show and do. */
export interface PickerHooks {
  allowed(): boolean;
  naming(query: string): boolean;
  /** `at`: the typed "@…" as the text draws it (the suggestion's mark), which the panel follows as the page scrolls; the caret's box when there is none. */
  show(query: string, range: Range, at: Element | DOMRect | null): void;
  hide(): void;
  key(event: KeyboardEvent): boolean;
}

/** Inside code (a code block, a "Kept as Markdown" block, a code mark) @ is text. */
function inCode(state: EditorState, at: number): boolean {
  const $at = state.doc.resolve(at);
  const code = state.schema.marks['code'];
  return !!$at.parent.type.spec.code || (!!code && !!code.isInSet($at.marks()));
}

/** The @ picker's plugin (`@tiptap/suggestion`, design call 20), ahead of the editor's own keys (priority 1000), so ↑ ↓, Enter, Tab and Escape are the picker's while it is open: Escape closes it only, the typed text kept. */
export const mentionPicking = (hooks: PickerHooks) =>
  Extension.create({
    name: 'mentionPicker',
    priority: 1100,
    addProseMirrorPlugins() {
      return [
        Suggestion({
          editor: this.editor,
          pluginKey: MENTION_PICKER,
          char: '@',
          allowSpaces: true,
          // It opens only where the text has the caret: a draft that ends in "@", loaded again with the page, opens nothing the keyboard cannot reach. An open picker is closed on blur by the editor, which keeps it closed when the text is focused again.
          allow: ({ editor, state, range, isActive }) =>
            hooks.allowed() && (isActive || editor.view.hasFocus()) && !inCode(state, range.from),
          shouldShow: ({ query }) => hooks.naming(query),
          render: () => ({
            onStart: (props) =>
              hooks.show(
                props.query,
                props.range,
                props.decorationNode ?? props.clientRect?.() ?? null,
              ),
            onUpdate: (props) =>
              hooks.show(
                props.query,
                props.range,
                props.decorationNode ?? props.clientRect?.() ?? null,
              ),
            onExit: () => hooks.hide(),
            onKeyDown: ({ event }) => hooks.key(event),
          }),
        }),
      ];
    },
  });

/**
 * The @ picker's panel (For you design, "Mentions"): the app's menu panel with a list of the readers offered (a face and the name, the chosen one with the command menu's fill, at most eight rows showing and the list scrolling), and quiet lines under it for the people named and not offered, or for nobody. It never takes focus: the text keeps the caret and points at the chosen row (`aria-activedescendant`), and a press on a row chooses it (the press, not the click); no press on the panel, a row, its heading or a quiet line, takes the caret from the text.
 */
@Component({
  selector: 'app-mention-picker',
  imports: [Face],
  // No press anywhere on the panel takes the caret from the text: its heading and quiet lines as much as its rows.
  host: { class: 'wl-mention-picker wl-menu-panel', '(mousedown)': '$event.preventDefault()' },
  template: `
    <p class="head" [id]="ids() + '-head'" i18n>People who can read {{ project() }}</p>
    @if (choices().offered.length) {
      <!-- tabindex -1, as the command menu's list: Chrome makes a scrolling box a Tab stop of its own, and the text keeps the caret. -->
      <ul class="list" role="listbox" tabindex="-1" [attr.aria-labelledby]="ids() + '-head'">
        @for (person of choices().offered; track person.id; let at = $index) {
          <li
            class="row"
            role="option"
            [id]="optionId(at)"
            [attr.aria-selected]="at === chosen()"
            (mousedown)="chose.emit(person)"
          >
            <app-face [person]="person" [size]="20" decorative />
            <span class="name">{{ person.name }}</span>
          </li>
        }
      </ul>
    } @else {
      <p class="quiet" i18n>Nobody by that name can read {{ project() }}.</p>
    }
    @for (name of choices().named; track name) {
      <p class="quiet" i18n>{{ name }} cannot open {{ project() }} and is not offered.</p>
    }
  `,
  styles: `
    :host {
      --mention-picker-width: 256px; /* the prototype's picker */
      --menu-min-width: 0;
      inline-size: min(var(--mention-picker-width), calc(100vw - 2 * var(--space-16)));
      max-inline-size: 100%;
      gap: 0;
      padding: var(--space-6);
    }
    .head {
      margin: 0;
      padding: var(--space-4) var(--space-10) var(--space-6);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-medium);
      color: var(--text3);
      overflow-wrap: anywhere;
    }
    .list {
      max-block-size: calc(8 * var(--control-md));
      margin: 0;
      padding: 0;
      overflow-y: auto;
      list-style: none;
      overscroll-behavior: contain;
    }
    .row {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-block-size: var(--control-md);
      padding: 0 var(--space-10);
      border-radius: var(--radius-md);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      color: var(--text);
      cursor: pointer;
    }
    .name {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    /* The command menu's highlight, its fill; no ring inside the panel's edge and no orange bar (orange is the caret's alone here). */
    .row[aria-selected='true'] {
      background: var(--hover);
      font-weight: var(--fw-semibold);
    }
    @media (hover: hover) {
      .row:hover {
        background: var(--hover);
      }
    }
    .quiet {
      margin: 0;
      padding: var(--space-6) var(--space-10) var(--space-4);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
      overflow-wrap: anywhere;
    }
  `,
})
export class MentionPicker {
  readonly project = input.required<string>();
  readonly choices = input.required<MentionChoices>();
  readonly chosen = input(0);
  /** The start of its elements' ids: the text names the chosen option by it (`aria-activedescendant`, `mentionOptionId`). */
  readonly ids = input.required<string>();
  readonly chose = output<PersonRef>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // The chosen row stays in view as ↑ ↓ move past the eight that show.
    effect(() => {
      const at = this.chosen();
      this.choices();
      queueMicrotask(() =>
        this.host.querySelector(`#${this.optionId(at)}`)?.scrollIntoView?.({ block: 'nearest' }),
      );
    });
  }

  protected optionId(at: number): string {
    return mentionOptionId(this.ids(), at);
  }
}

export const mentionOptionId = (ids: string, at: number) => `${ids}-option-${at}`;
