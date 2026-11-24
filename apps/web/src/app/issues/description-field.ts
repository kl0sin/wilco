import {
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

/** What the field asks of the loaded editor (`description-editor.ts`). */
export interface LoadedDescriptionEditor {
  readonly changed: OutputRef<string>;
  readonly commit: OutputRef<void>;
  readonly escaped: OutputRef<void>;
  focus(): void;
  flush(): void;
}

/** Links `editor.css` (the editor's text styles, built on their own and not injected: angular.json) once; answers when it has loaded or failed, so the editor does not show unstyled for a moment, or after two seconds at most, so a stalled sheet never holds the editor back. */
function linkStyles(): Promise<void> {
  if (document.querySelector('link[data-wl-editor]')) return Promise.resolve();
  return new Promise((done) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'editor.css';
    link.dataset['wlEditor'] = '';
    link.onload = link.onerror = () => done();
    setTimeout(done, 2000);
    document.head.append(link);
  });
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
      ]).then(([editor]) => editor),
  },
);

/**
 * Where a description is written (the issue page's card, look `card`; the New issue dialog, look `dialog`): the description editor, loaded the first time one is shown so that reading an issue costs nothing more. Until its chunk arrives the place is the plain Markdown text area, in the editor's own frame and height with the toolbar's room kept, so nothing blocks typing and nothing moves when the editor takes over with what was typed and the focus; if the chunk cannot load, the text area stays and a quiet line says so. The value is the Markdown, two-way.
 */
@Component({
  selector: 'app-description-field',
  host: { '[class.look-dialog]': "look() === 'dialog'" },
  template: `
    <div class="frame">
      @if (!loaded()) {
        <div class="room" aria-hidden="true"></div>
        <textarea
          #plain
          class="plain"
          maxlength="50000"
          spellcheck="true"
          [attr.aria-label]="label()"
          [placeholder]="placeholder()"
          [readOnly]="readOnly()"
          (input)="value.set($any($event.target).value)"
          (keydown)="key($event)"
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
    :host {
      --editor-bar: 42px; /* 30 px buttons, 6 above and below */
      --editor-pad: var(--space-12) var(--space-16) var(--space-14);
      --editor-pad-block: 26px; /* the two above */
      --editor-min: 154px; /* seven lines of 22 */
      --editor-bar-bg: var(--field);
      --editor-border: 1px;
      --editor-bar-radius: calc(
        var(--radius-lg) - var(--editor-border)
      ); /* inside the frame's border */
      display: block;
      min-inline-size: 0;
    }
    :host(.look-dialog) {
      --editor-pad: var(--space-8) 0;
      --editor-pad-block: 16px;
      --editor-min: 132px; /* six lines */
      --editor-bar-bg: var(--card);
      --editor-bar-radius: 0;
      --editor-bar-pad: 0;
      --editor-bar-margin: calc(-1 * var(--space-8));
    }
    /* A border, not the inset ring: the sticky toolbar's fill would cover a ring. */
    .frame {
      border: var(--editor-border) solid var(--control-ring);
      border-radius: var(--radius-lg);
      background: var(--field);
      transition: var(--transition-colors);
    }
    .frame:focus-within {
      border-color: var(--text2);
    }
    :host(.look-dialog) .frame {
      border: 0;
      border-radius: 0;
      background: none;
    }
    .room {
      block-size: var(--editor-bar);
      box-shadow: var(--divider-below);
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
  readonly look = input<'card' | 'dialog'>('card');
  readonly label = input($localize`Description`);
  readonly placeholder = input($localize`Add steps, a screenshot or a log line`);
  readonly readOnly = input(false);
  /** Ctrl/⌘+Enter in the text. */
  readonly commit = output();
  /** Escape in the text (the link popover takes its own Escape first). */
  readonly escaped = output();
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  private readonly slot = viewChild.required('slot', { read: ViewContainerRef });
  private readonly plain = viewChild<ElementRef<HTMLTextAreaElement>>('plain');
  private editor: ComponentRef<LoadedDescriptionEditor> | null = null;
  private readonly injector = inject(Injector);

  constructor() {
    const load = inject(DESCRIPTION_EDITOR);
    let gone = false;
    inject(DestroyRef).onDestroy(() => (gone = true));
    // Not a [value] binding: a value set back to what was last bound (Create another clears what was typed but never bound) would not reach the text area.
    effect(() => {
      const value = this.value();
      const plain = this.plain()?.nativeElement;
      if (plain && plain.value !== value) plain.value = value;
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

  /** Makes sure `value` holds what is in the editor now: called before it is saved or created. */
  flush(): void {
    this.editor?.instance.flush();
  }

  /** Inputs set from an effect and outputs subscribed (not `bindings`: those would add code to the initial bundle's core). */
  private mount(type: Type<LoadedDescriptionEditor>): void {
    const typing = !!this.plain() && document.activeElement === this.plain()?.nativeElement;
    const editor = this.slot().createComponent(type);
    effect(
      () => {
        editor.setInput('value', this.value());
        editor.setInput('label', this.label());
        editor.setInput('placeholder', this.placeholder());
        editor.setInput('readOnly', this.readOnly());
      },
      { injector: this.injector },
    );
    editor.instance.changed.subscribe((markdown) => this.value.set(markdown));
    editor.instance.commit.subscribe(() => this.commit.emit());
    editor.instance.escaped.subscribe(() => this.escaped.emit());
    this.editor = editor;
    this.loaded.set(true);
    if (typing) editor.instance.focus();
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.commit.emit();
    } else if (event.key === 'Escape') this.escaped.emit();
  }
}
