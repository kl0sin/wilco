import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  Injector,
  ViewContainerRef,
  afterNextRender,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
  type ComponentRef,
  type OutputRef,
  type Type,
} from '@angular/core';
import type { FileTarget } from '../attachments/file-target';
import { linkProse } from '../ui/atoms/prose-styles';
import { restoreEndings, toLF } from './line-endings';

/** What the field asks of the loaded editor (`description-editor.ts`). */
export interface LoadedDescriptionEditor {
  readonly changed: OutputRef<string>;
  readonly commit: OutputRef<void>;
  readonly escaped: OutputRef<void>;
  focus(): void;
  flush(): void;
  takeFiles(files: readonly File[]): boolean;
}

let linked: Promise<void> | null = null;

/** Links `editor.css` (the editor's text styles, built on their own and not injected: angular.json) once; answers when it has loaded or failed, so the editor does not show unstyled for a moment, or after two seconds at most, so a stalled sheet never holds the editor back. Every ask gets the same answer: a second ask while the sheet is on its way (the composer started the load on hover, the field asks again) waits for it too. */
export function linkStyles(): Promise<void> {
  void linkProse();
  linked ??= document.querySelector('link[data-wl-editor]')
    ? Promise.resolve()
    : new Promise((done) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'editor.css';
        link.dataset['wlEditor'] = '';
        link.onload = link.onerror = () => done();
        setTimeout(done, 2000);
        document.head.append(link);
      });
  return linked;
}

/** Loads the editor's chunk and its styles. A spec gives one that never answers (the plain text area stays) or one that fails. */
export const DESCRIPTION_EDITOR = new InjectionToken<() => Promise<Type<LoadedDescriptionEditor>>>(
  'the description editor',
  {
    providedIn: 'root',
    factory: () => () =>
      Promise.all([
        import('./description-editor').then((loaded) => loaded.DescriptionEditor),
        linkStyles(),
        linkProse(),
      ]).then(([editor]) => editor),
  },
);

/**
 * Where a description or a comment is written (the issue page's card, look `card`; the New issue dialog, look `dialog`; a comment in the issue's Activity, look `comment`, the card look three lines high): the description editor, loaded the first time one is shown so that reading an issue costs nothing more. Until its chunk arrives the place is the plain Markdown text area, at the editor's own height with the toolbar's room kept, so nothing blocks typing and nothing moves when the editor takes over with what was typed and the focus; if the chunk cannot load, the text area stays and a quiet line says so. The value is the Markdown, two-way.
 */
@Component({
  selector: 'app-description-field',
  host: {
    '[class.look-dialog]': "look() === 'dialog'",
    '[class.look-comment]': "look() === 'comment'",
  },
  template: `
    <div class="frame">
      @if (!loaded()) {
        <div #room class="room" aria-hidden="true"></div>
        <textarea
          #plain
          class="plain"
          maxlength="50000"
          spellcheck="true"
          [attr.aria-label]="label()"
          [placeholder]="leadLine() ?? placeholder()"
          [readOnly]="readOnly() || locked()"
          (input)="typePlain($any($event.target).value)"
          (keydown)="key($event)"
          (blur)="swapSoon()"
        ></textarea>
      }
      <!-- The anchor the editor is put after: an empty element, as an ng-container or ng-template would add an instruction to the initial bundle. -->
      <span #slot></span>
    </div>
    @if (failed()) {
      <p class="failed" i18n>The formatting tools did not load: Markdown works here as it is.</p>
    }
  `,
  styles: `
    /* One look in both places (the owner's ruling): no frame and no ring, the toolbar over a hairline, the text on the card's own surface in line with the read view. The bar reaches a button's inset past the text, so its first icon starts where the text does. */
    :host {
      --editor-bar: 42px; /* 30 px buttons, 6 above and below */
      --editor-pad: var(--space-8) 0;
      --editor-pad-block: 16px; /* the two above */
      --editor-min: 154px; /* seven lines of 22 */
      --editor-bar-margin: calc(-1 * var(--space-8));
      display: block;
      min-inline-size: 0;
    }
    :host(.look-dialog) {
      --editor-min: 132px; /* six lines */
    }
    /* A comment, in the issue's Activity: the card look with three lines (66 px). */
    :host(.look-comment) {
      --editor-min: calc(3 * var(--lh-long));
    }
    /* The composer's opening lets the room in (comment-composer.ts sets the animation; elsewhere none). The loaded toolbar takes it over where it stands (editor.css, swap). */
    .room {
      block-size: var(--editor-bar);
      margin-inline: var(--editor-bar-margin);
      box-shadow: var(--divider-below);
      animation: var(--editor-room-enter, none);
    }
    .plain {
      box-sizing: border-box;
      display: block;
      inline-size: 100%;
      min-block-size: calc(var(--editor-min) + var(--editor-pad-block));
      margin: 0;
      padding: var(--editor-pad);
      border: 0;
      background: transparent;
      resize: vertical;
      field-sizing: content;
      outline: none;
      font: var(--fw-regular) var(--fs-mono-md) / var(--lh-mono-md) var(--font-mono);
      font-stretch: var(--stretch-mono);
      color: var(--text);
      caret-color: var(--accent);
    }
    .plain::placeholder {
      color: var(--text3);
    }
    /* A comment's stand-in sets its text as the editor will (prose.css) and has no handle the editor lacks: the editor takes over with no change of font. */
    :host(.look-comment) .plain {
      font: var(--fw-regular) var(--fs-body) / var(--lh-long) var(--font-sans);
      font-stretch: normal;
      resize: none; /* the editor has no handle either */
    }
    /* Under 900 the page's slim top line is sticky too: the toolbar stops under it. */
    @media (width < 900px) {
      :host {
        --editor-bar-top: var(--control-xxl);
      }
      :host(.look-dialog) {
        --editor-bar-top: 0;
      }
    }
    .failed {
      margin: var(--space-6) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
  `,
})
export class DescriptionField {
  readonly value = model('');
  readonly look = input<'card' | 'dialog' | 'comment'>('card');
  readonly label = input($localize`Description`);
  readonly placeholder = input($localize`Add steps, a screenshot or a log line`);
  readonly readOnly = input(false);
  /** A send or save of the text is on its way: nothing typed is taken (the editor's toolbar and look stay). */
  readonly locked = input(false);
  /** The editor's `leadLine`: a release's hinted first line; null everywhere else. */
  readonly leadLine = input<string | null>(null);
  /** Where a file pasted, dropped or attached in the text goes; null where the text takes none. */
  readonly files = input<FileTarget | null>(null);
  /** The @ picker (`DescriptionEditor.mentions`). */
  readonly mentions = input(true);
  /** The toolbar's few tools (`DescriptionEditor.slim`): the portal's. */
  readonly slim = input(false);
  /** Ctrl/⌘+Enter in the text. */
  readonly commit = output();
  /** Escape in the text (the link popover takes its own Escape first). */
  readonly escaped = output();
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  private readonly slot = viewChild.required('slot', { read: ViewContainerRef });
  private readonly plain = viewChild<ElementRef<HTMLTextAreaElement>>('plain');
  private readonly room = viewChild<ElementRef<HTMLElement>>('room');
  private editor: ComponentRef<LoadedDescriptionEditor> | null = null;
  /** Shows the loaded editor in the text area's place, unless the swap has to wait (see `mount`). */
  private swap: (() => void) | null = null;
  /** The value as it came from outside, and the value last made by typing in the plain text area. */
  private baseline = '';
  private typed = '';
  private readonly injector = inject(Injector);
  private readonly changes = inject(ChangeDetectorRef);

  constructor() {
    const load = inject(DESCRIPTION_EDITOR);
    let gone = false;
    inject(DestroyRef).onDestroy(() => (gone = true));
    // Not a [value] binding: a value set back to what was last bound (Create another clears what was typed but never bound) would not reach the text area.
    effect(() => {
      const value = this.value();
      // A value that did not come from typing here is the text the endings are given back from.
      if (value !== this.typed) this.baseline = value;
      const plain = this.plain()?.nativeElement;
      // A text area holds LF whatever it is given: compared as such, so the caret does not jump.
      if (plain && plain.value !== toLF(value)) plain.value = value;
    });
    afterNextRender(() => {
      load().then(
        (type) => {
          if (!gone) this.mount(type);
        },
        () => {
          if (!gone) this.failed.set(true);
        },
      );
    });
  }

  /** The caret into the text: the editor's, or the text area's while it loads. */
  focus(): void {
    if (this.editor) this.editor.instance.focus();
    else this.plain()?.nativeElement.focus();
  }

  /** Empties the field (Create another), also when the emptied value was never bound in. */
  clear(): void {
    this.value.set('');
  }

  /** Files dropped or pasted off the text, into it at its end (the New issue dialog's veil): false while the editor has not loaded or takes none. */
  takeFiles(files: readonly File[]): boolean {
    return this.editor?.instance.takeFiles(files) ?? false;
  }

  /** Makes sure `value` holds what is in the editor now: called before it is saved or created. */
  flush(): void {
    this.editor?.instance.flush();
  }

  /** Inputs set from an effect and outputs subscribed (not `bindings`: those would add code to the initial bundle's core). */
  private mount(type: Type<LoadedDescriptionEditor>): void {
    const editor = this.slot().createComponent(type);
    // Hidden until it has drawn its text (its own afterNextRender, which runs before the one below): the text area keeps the place till then, and the two swap in one task, so nothing on the page moves.
    const host = editor.location.nativeElement as HTMLElement;
    host.style.display = 'none';
    effect(
      () => {
        editor.setInput('value', this.value());
        editor.setInput('label', this.label());
        editor.setInput('placeholder', this.placeholder());
        editor.setInput('readOnly', this.readOnly());
        editor.setInput('locked', this.locked());
        editor.setInput('leadLine', this.leadLine());
        editor.setInput('files', this.files());
        editor.setInput('mentions', this.mentions());
        editor.setInput('slim', this.slim());
      },
      { injector: this.injector },
    );
    editor.instance.changed.subscribe((markdown) => this.value.set(markdown));
    editor.instance.commit.subscribe(() => this.commit.emit());
    editor.instance.escaped.subscribe(() => this.escaped.emit());
    this.swap = () => {
      const plain = this.plain()?.nativeElement;
      const typing = !!plain && document.activeElement === plain;
      // Markdown keeps no white space at the end of a block: a text typed here ending in a space or a line break would load without it, and the next word would run into the last. The swap waits for the next character typed, or for the person to leave the field (a text that came from outside swaps at once).
      if (typing && this.value() === this.typed && /\s$/.test(plain.value)) return;
      // The room may still be entering (the composer's opening): the toolbar goes on from the same moment, so its hairline neither pops in nor blinks.
      const entered = this.room()?.nativeElement.getAnimations?.()[0]?.currentTime ?? null;
      this.swap = null;
      host.style.removeProperty('display');
      this.editor = editor;
      this.loaded.set(true);
      this.changes.detectChanges();
      const bar = host.querySelector('app-description-toolbar');
      for (const running of bar?.getAnimations?.() ?? [])
        if (entered === null) running.finish();
        else running.currentTime = entered;
      if (typing) editor.instance.focus();
    };
    this.swapSoon();
  }

  /** Once what was typed has reached the hidden editor. */
  protected swapSoon(): void {
    if (this.swap) afterNextRender(() => this.swap?.(), { injector: this.injector });
  }

  /** Typed into the plain text area, which hands back LF: the description's endings come back through the one exit. */
  protected typePlain(text: string): void {
    this.typed = restoreEndings(this.baseline, text);
    this.value.set(this.typed);
    this.swapSoon();
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.commit.emit();
    } else if (event.key === 'Escape') this.escaped.emit();
  }
}
