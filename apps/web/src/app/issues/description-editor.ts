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
import { EditorState, Plugin } from '@tiptap/pm/state';
import { Placeholder } from '@tiptap/extensions';
import { DescriptionLink } from './description-link';
import {
  LOADING,
  loadDescription,
  pastedNodes,
  saveDescription,
  type Baseline,
} from './description-save';
import { descriptionExtensions } from './description-schema';
import { restoreEndings } from './line-endings';
import { DescriptionToolbar } from './description-toolbar';

/** Markdown typed or copied as plain text (from a terminal, an assistant, a .md file): it is pasted as formatted content. */
const LOOKS_LIKE_MARKDOWN =
  /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\|.*\||<[a-zA-Z!/])|&[a-z]+;|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|`[^`]+`/;
/** Rich text that carries its own formatting is left to the editor, which keeps what its schema has and drops styles, fonts and colours; so is a mention the editor's own clipboard carries. */
const FORMATTED_HTML =
  /<(strong|b|em|i|ul|ol|li|h[1-6]|a |table|pre|blockquote)[\s>]|data-mention=/i;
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
  // A Link near the right edge (a narrow screen): the popover ends at its end instead.
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6, offsetX: 8 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6, offsetX: 8 },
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
        [readOnly]="readOnly() || locked()"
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
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="16"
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
  /** A send or save of this text is on its way: nothing typed is taken, so nothing typed meanwhile can be lost when it lands; the toolbar and the look stay as they are. */
  readonly locked = input(false);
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
  /** The Markdown as it was when the source mode opened: the endings the text area's LF are given back from. */
  private sourceFrom = '';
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
      // Read-only, the text stays an editing host, so it keeps its tab stop and its caret (its only focus mark: the text has no ring, the owner's ruling) to read and select by keyboard; the guard below takes no change.
      if (readOnly) editor.view.dom.setAttribute('aria-readonly', 'true');
      else editor.view.dom.removeAttribute('aria-readonly');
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
    else {
      editor.commands.focus('end');
      // The command focuses on the next frame: a key typed before it (as the plain text area gives way to the editor) would fall to the page, where E opens the description. Focused now, no key lands in between.
      editor.view.focus();
    }
  }

  /** Sends the Markdown now if it changed: before a save or a create reads it (`stored`: read back in context, see `saveDescription`). */
  flush(stored = true): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const editor = this.editor();
    if (!editor || !this.base || this.source()) return;
    // A rest while typing keeps the draft; a save, a blur, a closing or a hidden page reads the whole text back in context (`saveDescription`).
    const markdown = saveDescription(editor, this.base, { check: stored });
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
    const readOnly = () => untracked(this.readOnly);
    const refused = () => readOnly() || untracked(this.locked);
    // ponytail: composition text (IME) cannot be cancelled before it lands; the guard refuses the change it makes, and the next transaction draws the text again.
    const guard = Extension.create({
      name: 'readOnlyGuard',
      addProseMirrorPlugins: () => [
        new Plugin({
          filterTransaction: (tr) =>
            !tr.docChanged ||
            !refused() ||
            !!tr.getMeta(LOADING) ||
            !!tr.getMeta('appendedTransaction'),
          props: {
            handleDOMEvents: {
              beforeinput: (_view, event) => {
                if (refused()) event.preventDefault();
                return refused();
              },
              // Read-only, Tab and Shift+Tab move focus on (in a list they would indent): true leaves the key to the browser.
              keydown: (_view, event) => readOnly() && event.key === 'Tab',
            },
          },
        }),
      ],
    });
    const editor: Editor = new Editor({
      element: this.surface().nativeElement,
      extensions: descriptionExtensions([
        keys,
        guard,
        Placeholder.configure({ placeholder: this.placeholder() }),
      ]),
      injectCSS: false,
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
    this.timer = setTimeout(() => this.flush(false), REST_MS);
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
      this.sourceFrom = this.sent;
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
    // A text area hands back LF: the description's own endings come back through the one exit.
    const markdown = restoreEndings(this.sourceFrom, typed);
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
