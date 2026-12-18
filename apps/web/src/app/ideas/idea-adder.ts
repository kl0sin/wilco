import { Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';

/** An idea as the adder puts it in: its title and why (the description). */
export interface NewIdea {
  title: string;
  description: string;
}

/** The idea just put in, for the line under the field. */
export interface JustPut {
  key: string;
  title: string;
  group: string;
}

const TITLE_MAX = 255;

/** The adder's split (ideas design, "Putting an idea in"): the first sentence, to the first `.`, `?` or `!` followed by a space or a line break, or to a line break, is the title, its full stop left off as the prototype does; the rest is the why. A title over 255 characters is cut at its last space (or at 255), the rest joining the why. */
export function splitIdea(text: string): NewIdea {
  const typed = text.trim();
  const end = /[.?!](?=\s)|\n/.exec(typed);
  let title = (end ? typed.slice(0, end.index + (end[0] === '\n' ? 0 : 1)) : typed).trim();
  let rest = end ? typed.slice(end.index + 1).trim() : '';
  if (title.length > TITLE_MAX) {
    const space = title.lastIndexOf(' ', TITLE_MAX);
    const cut = space > 0 ? space : TITLE_MAX;
    rest = `${title.slice(cut).trim()}${rest ? ` ${rest}` : ''}`;
    title = title.slice(0, cut).trim();
  }
  return { title: title.endsWith('.') ? title.slice(0, -1).trimEnd() : title, description: rest };
}

let adders = 0;

/**
 * The adder, the list card's first line for people on the board (ideas design, "Putting an idea in"; the prototype's `.adder`): a plus glyph and one writing field, its focus the caret alone, "↵ puts it in" at its end (gone below 640, where the placeholder is shorter). Once there is a second sentence, two quiet lines show the title and why; they, a refusal and "Just put in" take turns in one room under the field, the refusal first, so nothing below moves between them. Enter sends it through `submit`, which answers null when it is in or the refusal's sentence: in, the field clears and keeps focus; refused, the text stays and the reason is said under it. The field is never disabled while sending (focus would drop to the body): it is read-only, and Enter is ignored. The page says "Just put in: …, under …" through `just`, the title a link handed to `openIdea`. No Undo: no create has one in wilco.
 */
@Component({
  selector: 'app-idea-adder',
  imports: [Icon, KeyCap],
  template: `
    <div class="adder">
      <app-icon class="plus" name="plus" [size]="16" />
      <label class="tw:sr-only" [for]="id" i18n>Put in an idea</label>
      <input
        #field
        [id]="id"
        type="text"
        autocomplete="off"
        [placeholder]="placeholder"
        [readOnly]="busy()"
        [value]="text()"
        (input)="typed($event)"
        (keydown.enter)="put($event)"
      />
      <span class="hint"><app-key-cap [key]="'↵'" /><span i18n>puts it in</span></span>
    </div>
    @if (refusal() || split().description || just()) {
      <div class="room">
        @if (refusal(); as refusal) {
          <p class="said refusal" role="alert">{{ refusal }}</p>
        } @else if (split().description) {
          <p class="preview">
            <b i18n>Title:</b><span>{{ split().title }}</span> <b i18n>Why:</b
            ><span>{{ split().description }}</span>
          </p>
        } @else if (just(); as just) {
          <p class="said just">
            {{ justWords().before
            }}<a
              [href]="'/issues/' + just.key"
              [attr.data-peek]="just.key"
              (click)="open($event, just.key)"
              >{{ just.title }}</a
            >{{ justWords().after }}
          </p>
        }
      </div>
    }
  `,
  styles: `
    /* The prototype's .adder, .preview and .just: 52 px, 20 px in, a 22 px glyph cell, 12 apart; the lines under it start under the field (54 px in), the rule under them; the preview covers the adder's own rule, so the field and its two lines read as one. They take turns in one room as tall as the tallest (two lines of "Just put in"), so nothing below moves between typing, a refusal and "Just put in". */
    :host {
      --adder-height: 52px;
      --adder-pad: var(--space-20);
      --adder-glyph: 22px;
      --adder-in: 54px;
      --adder-font: 14.5px;
      --adder-field: 50px;
      --said-top: 9px;
      --said-line: 19px;
      --room: calc(var(--said-top) + 2 * var(--said-line) + var(--space-10));
      --link-under: 3px;
      --adder-rule: inset 0 -1px 0 var(--hairline);
      display: block;
    }
    .adder {
      box-shadow: var(--adder-rule);
      display: flex;
      align-items: center;
      gap: var(--space-12);
      min-block-size: var(--adder-height);
      padding-inline: var(--adder-pad);
      color: var(--text3);
    }
    .plus {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: var(--adder-glyph);
      block-size: var(--adder-glyph);
    }
    input {
      flex: 1;
      min-inline-size: 0;
      block-size: var(--adder-field);
      padding: 0;
      border: 0;
      background: none;
      outline: none;
      caret-color: var(--accent);
      color: var(--text);
      font: inherit;
      font-size: var(--adder-font);
      line-height: var(--lh-body);
    }
    input::placeholder {
      color: var(--text3);
      opacity: 1;
    }
    .hint {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      font-size: var(--fs-caption);
      line-height: var(--lh-body);
      white-space: nowrap;
    }
    .room {
      display: grid;
      grid-template-rows: 1fr;
      min-block-size: var(--room);
      box-shadow: var(--adder-rule);
    }
    .preview,
    .said {
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text3);
      animation: wl-fade-in var(--dur-base) var(--curve-out) both;
    }
    .preview {
      display: grid;
      align-self: start;
      background: var(--card);
      grid-template-columns: auto minmax(0, 1fr);
      column-gap: var(--space-10);
      row-gap: var(--space-2);
      margin-block-start: calc(-1 * var(--space-4));
      padding: 0 var(--adder-pad) var(--space-12) var(--adder-in);
      line-height: var(--lh-body);
    }
    .preview b {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
    .preview span {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    /* A one-line "Just put in" or refusal sits in the middle of the room, not on a blank band. */
    .said {
      align-self: center;
      padding: var(--said-top) var(--adder-pad) var(--space-10) var(--adder-in);
      line-height: var(--said-line);
    }
    .just {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }
    .refusal {
      color: var(--danger-text);
    }
    .just a {
      border-radius: var(--radius-xs);
      color: var(--text);
      font-weight: var(--fw-semibold);
      text-decoration: underline;
      text-decoration-color: var(--control-ring);
      text-underline-offset: var(--link-under);
    }
    .just a:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
    }
    /* At Briefing's foot (the prototype's .badd): its own card, 44 px under the last section, the lines under it on the page. */
    :host(.boxed) {
      --adder-pad: var(--space-18);
      --adder-in: 52px;
      --boxed-gap: 44px;
      margin-block-start: var(--boxed-gap);
    }
    :host(.boxed) .adder {
      border-radius: var(--radius-lane);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    :host(.boxed) .room {
      box-shadow: none;
    }
    :host(.boxed) .preview {
      background: none;
      margin-block-start: var(--space-8);
    }
    @media (width < 640px) {
      :host {
        --adder-pad: var(--space-16);
        --adder-in: 50px;
      }
      .hint {
        display: none;
      }
    }
    /* No key to press on a touch screen: "↵ puts it in" goes whole, as the key cap does (flow fix review I2). */
    @media (hover: none) {
      .hint {
        display: none;
      }
    }
  `,
})
export class IdeaAdder {
  /** Puts the idea in: null when it is in, else the refusal's sentence. */
  readonly submit = input.required<(idea: NewIdea) => Promise<string | null>>();
  /** The idea just put in, said under the field. */
  readonly just = input<JustPut | null>(null);
  /** The "Just put in" link, opened by a plain click: the page's `openIdea`. */
  readonly opened = output<string>();
  protected readonly id = `wl-adder-${adders++}`;
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);
  protected readonly split = computed(() => splitIdea(this.text()));
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  /** The prototype's shorter words where the field is narrow; read once, as the field is drawn. */
  protected readonly placeholder =
    typeof matchMedia === 'function' && matchMedia('(width < 640px)').matches
      ? $localize`Put in an idea, then Enter`
      : $localize`Put in an idea: what, then a sentence on why. Enter puts it in.`;
  /** One sentence for translators, split around the title, which is a link. */
  protected readonly justWords = computed(() => {
    const group = this.just()?.group ?? '';
    // Hidden by the list's filters, the idea has no group to name: the sentence says why it is not in sight.
    const [before = '', after = ''] = (
      group
        ? $localize`Just put in: ${'\u0000'}:title:, under ${group}:group:.`
        : $localize`Just put in: ${'\u0000'}:title:. Your filters hide it on the list.`
    ).split('\u0000');
    return { before, after };
  });

  /** Puts focus in the field (C, New idea, the command menu's New idea). */
  focus(): void {
    this.field().nativeElement.focus();
  }

  protected typed(event: Event): void {
    this.text.set((event.target as HTMLInputElement).value);
    this.refusal.set(null);
  }

  protected async put(event: Event): Promise<void> {
    if ((event as KeyboardEvent).isComposing) return;
    event.preventDefault();
    const idea = this.split();
    if (this.busy() || !idea.title) return;
    this.busy.set(true);
    const refusal = await this.submit()(idea);
    this.busy.set(false);
    this.refusal.set(refusal);
    if (refusal === null) {
      this.text.set('');
      this.field().nativeElement.value = '';
    }
  }

  protected open(event: MouseEvent, key: string): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.opened.emit(key);
  }
}
