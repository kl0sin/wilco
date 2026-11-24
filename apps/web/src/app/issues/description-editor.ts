import { CdkConnectedOverlay, type ConnectedPosition } from '@angular/cdk/overlay';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Editor, Extension } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { Placeholder } from '@tiptap/extensions';
import { DescriptionLink } from './description-link';
import { loadDescription, pastedNodes, saveDescription, type Baseline } from './description-save';
import { descriptionExtensions } from './description-schema';
import { DescriptionToolbar } from './description-toolbar';

/** Markdown typed or copied as plain text (from a terminal, an assistant, a .md file): it is pasted as formatted content. */
const LOOKS_LIKE_MARKDOWN =
  /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\|.*\||<[a-zA-Z!/])|&[a-z]+;|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|`[^`]+`/;
/** Rich text that carries its own formatting is left to the editor, which keeps what its schema has and drops styles, fonts and colours. */
const FORMATTED_HTML = /<(strong|b|em|i|ul|ol|li|h[1-6]|a |table|pre|blockquote)[\s>]/i;
/** How long typing rests before the Markdown is written (also written at once on blur, Ctrl/⌘+Enter, the page hiding and the editor closing). */
const REST_MS = 150;

const BELOW: ConnectedPosition[] = [
  {
    originX: 'start',
    originY: 'bottom',
    overlayX: 'start',
    overlayY: 'top',
    offsetY: 6,
    offsetX: -8,
  },
  {
    originX: 'start',
    originY: 'top',
    overlayX: 'start',
    overlayY: 'bottom',
    offsetY: -6,
    offsetX: -8,
  },
];

/**
 * The description editor (docs/superpowers/specs/2026-11-24-wilco-description-editor-design.md): Tiptap on the schema of `description-schema.ts`, holding Markdown. Its value is the Markdown string; the source it was loaded from is its baseline, and a save writes back every block, list item and table row that was not touched as it was (`description-save.ts`). The toolbar on top, the text styled by the read view's rules (`.prose`) so that entering and leaving edit mode does not move it, a link popover, Markdown shortcuts while typing, pasted Markdown turned into content, and a quiet "Markdown source" mode that shows and edits the stored text. Loaded only through `DescriptionField`, so none of it is in the initial bundle; the text's styles are `styles/editor.css`, linked with the chunk (ProseMirror draws that DOM, so the template's encapsulated styles would not reach it). Zoneless: each transaction bumps a signal, and the Markdown is written once typing rests. Ctrl/⌘+Enter sends `commit`, Escape `escaped`.
 */
@Component({
  selector: 'app-description-editor',
  imports: [CdkConnectedOverlay, DescriptionLink, DescriptionToolbar],
  host: { class: 'wl-editor-body' },
  template: `
    @if (!readOnly()) {
      <app-description-toolbar
        [editor]="editor()"
        [state]="state()"
        [source]="source()"
        [readOnly]="readOnly()"
        (link)="openLink($event)"
        (sourceToggled)="toggleSource()"
        (back)="focus()"
        (commit)="flush(); commit.emit()"
      />
    }
    <div #surface class="wl-editor-surface" [hidden]="source()"></div>
    @if (source()) {
      <textarea
        #sourceField
        class="wl-editor-source"
        spellcheck="false"
        maxlength="50000"
        [attr.aria-label]="sourceLabel"
        [readOnly]="readOnly()"
        [value]="text()"
        (input)="typeSource($any($event.target).value)"
        (keydown)="sourceKey($event)"
      ></textarea>
    }
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="linkAt() ?? host"
      [cdkConnectedOverlayOpen]="!!linkAt()"
      [cdkConnectedOverlayPositions]="below"
      (overlayOutsideClick)="closeLink(false)"
      (detach)="closeLink(false)"
    >
      <app-description-link
        [href]="linkHref()"
        (applied)="setLink($event)"
        (removed)="removeLink()"
        (closed)="closeLink($event)"
      />
    </ng-template>
  `,
})
export class DescriptionEditor {
  /** The Markdown. A value set from outside that differs from the last one sent (a draft that came back, Create another) is loaded afresh as the new baseline. */
  readonly value = input('');
  readonly label = input($localize`Description`);
  readonly placeholder = input($localize`Add steps, a screenshot or a log line`);
  readonly readOnly = input(false);
  readonly changed = output<string>();
  /** Ctrl/⌘+Enter. */
  readonly commit = output();
  readonly escaped = output();
  protected readonly editor = signal<Editor | null>(null);
  protected readonly state = signal(0);
  protected readonly source = signal(false);
  protected readonly text = signal('');
  protected readonly linkAt = signal<HTMLElement | null>(null);
  protected readonly linkHref = signal('');
  protected readonly below = BELOW;
  protected readonly sourceLabel = $localize`Description, Markdown source`;
  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly toolbar = viewChild(DescriptionToolbar);
  private readonly sourceField = viewChild<ElementRef<HTMLTextAreaElement>>('sourceField');
  private base: Baseline | null = null;
  /** The Markdown last sent (or loaded): what `value` is compared with. */
  private sent = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wantsFocus = false;
  private readonly injector = inject(Injector);

  constructor() {
    const onHide = () => this.flush();
    afterNextRender(() => this.create());
    addEventListener('pagehide', onHide);
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('pagehide', onHide);
      this.flush();
      this.editor()?.destroy();
    });
    effect(() => {
      const value = this.value();
      untracked(() => {
        const editor = this.editor();
        if (editor && value !== this.sent) this.reload(editor, value);
      });
    });
    effect(() => {
      const readOnly = this.readOnly();
      const editor = this.editor();
      if (!editor) return;
      editor.setEditable(!readOnly, false);
      // Read-only, the text is no stop of its own: with no caret it would show focus nowhere (the text has no ring, the owner's ruling). It stays readable and selectable.
      if (readOnly) {
        editor.view.dom.setAttribute('aria-readonly', 'true');
        editor.view.dom.removeAttribute('tabindex');
      } else {
        editor.view.dom.removeAttribute('aria-readonly');
        editor.view.dom.setAttribute('tabindex', '0');
      }
    });
  }

  /** Puts the caret at the end of the text (or in the source), now or as soon as the editor is made. */
  focus(): void {
    const editor = this.editor();
    if (!editor) {
      this.wantsFocus = true;
      return;
    }
    if (this.source()) this.sourceField()?.nativeElement.focus();
    else editor.commands.focus('end');
  }

  /** Sends the Markdown now if it changed: before a save or a create reads it. */
  flush(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const editor = this.editor();
    if (!editor || !this.base || this.source()) return;
    const markdown = saveDescription(editor, this.base);
    if (markdown === this.sent) return;
    this.sent = markdown;
    this.changed.emit(markdown);
  }

  private create(): void {
    const keys = Extension.create({
      name: 'descriptionKeys',
      priority: 1000,
      addKeyboardShortcuts: () => ({
        // HardBreak binds Mod-Enter too; Shift-Enter still makes a line break.
        'Mod-Enter': () => {
          this.flush();
          this.commit.emit();
          return true;
        },
        // The toolbar from anywhere in the text (Shift+Tab indents in a list), the ARIA practices' key.
        'Alt-F10': () => {
          this.toolbar()?.focusStop();
          return true;
        },
        'Mod-k': () => {
          this.openLink(null);
          return true;
        },
        'Mod-Shift-b': ({ editor }) => editor.commands.toggleBlockquote(),
        Escape: () => {
          this.escaped.emit();
          return false;
        },
        // A Markdown table cell is one line: Enter and Shift-Enter do nothing there.
        Enter: ({ editor }) => editor.isActive('tableCell') || editor.isActive('tableHeader'),
        'Shift-Enter': ({ editor }) =>
          editor.isActive('tableCell') || editor.isActive('tableHeader'),
      }),
    });
    const editor: Editor = new Editor({
      element: this.surface().nativeElement,
      extensions: descriptionExtensions([
        keys,
        Placeholder.configure({ placeholder: this.placeholder() }),
      ]),
      injectCSS: false,
      editable: !this.readOnly(),
      editorProps: {
        attributes: {
          class: 'prose',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': this.label(),
          spellcheck: 'true',
          // Already a stop as an editing host; said, so it stays one read-only and counts where stops are listed.
          tabindex: '0',
        },
        handlePaste: (_view, event) => {
          const text = event.clipboardData?.getData('text/plain');
          const html = event.clipboardData?.getData('text/html');
          if (!text || editor.isActive('codeBlock') || editor.isActive('rawMarkdown')) return false;
          if ((html && FORMATTED_HTML.test(html)) || !LOOKS_LIKE_MARKDOWN.test(text)) return false;
          return editor.chain().focus().insertContent(pastedNodes(editor, text)).run();
        },
      },
      onTransaction: () => this.state.update((count) => count + 1),
      onUpdate: () => this.rest(),
      onBlur: () => this.flush(),
    });
    this.base = loadDescription(editor, this.value());
    this.sent = this.value();
    this.editor.set(editor);
    if (this.wantsFocus) {
      this.wantsFocus = false;
      editor.commands.focus('end');
    }
  }

  private rest(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), REST_MS);
  }

  /** A new baseline: the text loaded as it came, and nothing before it left to undo. */
  private reload(editor: Editor, markdown: string): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.base = loadDescription(editor, markdown);
    this.sent = markdown;
    this.text.set(markdown);
    const { doc, plugins, schema } = editor.state;
    editor.view.updateState(EditorState.create({ doc, plugins, schema }));
    this.state.update((count) => count + 1);
  }

  protected toggleSource(): void {
    const editor = this.editor();
    if (!editor) return;
    this.closeLink(false);
    if (!this.source()) {
      this.flush();
      this.text.set(this.sent);
      this.source.set(true);
      afterNextRender(() => this.sourceField()?.nativeElement.focus(), { injector: this.injector });
    } else {
      this.source.set(false);
      this.reload(editor, this.text());
      editor.commands.focus('end');
    }
  }

  /** A text area gives its value with LF line breaks: a description that came with CRLF keeps them. */
  protected typeSource(typed: string): void {
    const markdown = this.base?.crlf ? typed.replace(/\r?\n/g, '\r\n') : typed;
    this.text.set(markdown);
    this.sent = markdown;
    this.changed.emit(markdown);
  }

  protected sourceKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      this.commit.emit();
    } else if (event.key === 'Escape') this.escaped.emit();
  }

  /** Opens the link popover at the toolbar's Link (or at `anchor`), with the link under the caret selected. */
  protected openLink(anchor: HTMLElement | null): void {
    const editor = this.editor();
    if (!editor || this.source() || this.readOnly()) return;
    const href = (editor.getAttributes('link')['href'] as string | undefined) ?? '';
    if (href) editor.chain().extendMarkRange('link').run();
    this.linkHref.set(href);
    this.linkAt.set(
      anchor ??
        this.host.nativeElement.querySelector<HTMLElement>('[data-tool="link"]') ??
        this.host.nativeElement,
    );
  }

  protected setLink(href: string): void {
    const editor = this.editor();
    if (!editor) return;
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !this.linkHref())
      chain
        .insertContent({
          type: 'text',
          text: href.replace(/^mailto:/, ''),
          marks: [{ type: 'link', attrs: { href } }],
        })
        .run();
    else chain.extendMarkRange('link').setLink({ href }).run();
    this.linkAt.set(null);
  }

  protected removeLink(): void {
    this.editor()?.chain().focus().extendMarkRange('link').unsetLink().run();
    this.linkAt.set(null);
  }

  protected closeLink(refocus: boolean): void {
    if (!this.linkAt()) return;
    this.linkAt.set(null);
    if (refocus) this.editor()?.commands.focus();
  }
}
