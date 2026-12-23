import { CdkConnectedOverlay, type ConnectedPosition } from '@angular/cdk/overlay';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injectable,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Editor, Extension, type JSONContent, type Range } from '@tiptap/core';
import { EditorState, Plugin, TextSelection } from '@tiptap/pm/state';
import { Placeholder } from '@tiptap/extensions';
import { exitSuggestion } from '@tiptap/suggestion';
import {
  ATTACHMENT_ACCEPT,
  attachmentPath,
  kindByName,
  lookOf,
  type PersonRef,
  type UserListItem,
  userListSchema,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { AttachmentsStore, pastedFiles, type FileTarget } from '../attachments/attachments.store';
import { DescriptionLink } from './description-link';
import {
  LOADING,
  loadDescription,
  pastedNodes,
  saveDescription,
  type Baseline,
} from './description-save';
import { descriptionExtensions, type FileDrawing } from './description-schema';
import { IssueStore } from './issue.store';
import {
  MENTION_PICKER,
  MentionPicker,
  mentionChoices,
  mentionOptionId,
  mentionPicking,
  stillNaming,
} from './mention-picker';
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

/** The @ picker under the caret, its rows' text in line with the caret; above it when there is no room below. */
const UNDER_CARET: ConnectedPosition[] = [
  {
    originX: 'start',
    originY: 'bottom',
    overlayX: 'start',
    overlayY: 'top',
    offsetY: 6,
    offsetX: -16,
  },
  {
    originX: 'start',
    originY: 'top',
    overlayX: 'start',
    overlayY: 'bottom',
    offsetY: -6,
    offsetX: -16,
  },
];

/** The @ picker's 16 px from the window's edges. The overlay measures the bottom and end edges against a window already narrowed by both margins, so 16 there kept 32 and pushed a panel over a line near the window's foot away from it: those two are given as 0. */
const PICKER_MARGIN = { top: 16, start: 16, bottom: 0, end: 0 };

let editors = 0;

/** The organisation's people (`GET /users`), read once on the first @ of the app session, for the picker's "cannot open" lines; a failed read draws no line and is asked again on the next @. Provided in root but imported only by the editor's chunk. */
@Injectable({ providedIn: 'root' })
export class MentionDirectory {
  private readonly api = inject(ApiClient);
  private asked = false;
  readonly people = signal<readonly UserListItem[]>([]);

  async ask(): Promise<void> {
    if (this.asked) return;
    this.asked = true;
    const answer = await this.api.get('/users', userListSchema);
    if (answer.ok) this.people.set(answer.data);
    else this.asked = false;
  }
}

/**
 * The description editor (docs/superpowers/specs/2026-11-24-wilco-description-editor-design.md): Tiptap on the schema of `description-schema.ts`, holding Markdown. Its value is the Markdown string; the source it was loaded from is its baseline, and a save writes back every block, list item and table row that was not touched as it was (`description-save.ts`). The toolbar on top, the text styled by the read view's rules (`.prose`) so that entering and leaving edit mode does not move it, a link popover, Markdown shortcuts while typing, pasted Markdown turned into content, and a quiet "Markdown source" mode that shows and edits the stored text. Loaded only through `DescriptionField`, so none of it is in the initial bundle; the text's styles are `styles/editor.css`, linked with the chunk (ProseMirror draws that DOM, so the template's encapsulated styles would not reach it). Zoneless: each transaction bumps a signal, and the Markdown is written once typing rests. Ctrl/⌘+Enter sends `commit`, Escape `escaped`.
 */
@Component({
  selector: 'app-description-editor',
  imports: [CdkConnectedOverlay, DescriptionLink, DescriptionToolbar, MentionPicker],
  host: { class: 'wl-editor-body', '[class.wl-lead]': 'leadLine() !== null' },
  template: `
    @if (!readOnly()) {
      <app-description-toolbar
        [editor]="editor()"
        [state]="state()"
        [source]="source()"
        [readOnly]="readOnly()"
        [attach]="!!filesTarget()"
        [slim]="slim()"
        (link)="openLink($event)"
        (attachPressed)="picker.click()"
        (sourceToggled)="toggleSource()"
        (back)="focus()"
        (commit)="flush(); commit.emit()"
      />
    }
    <input
      #picker
      type="file"
      class="tw:sr-only"
      tabindex="-1"
      aria-hidden="true"
      multiple
      [accept]="accept"
      (change)="picked(picker)"
    />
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
    <ng-template
      #pickerPanel="cdkConnectedOverlay"
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="picking()?.at ?? host"
      [cdkConnectedOverlayOpen]="!!choices()"
      [cdkConnectedOverlayPositions]="underCaret"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="pickerMargin"
    >
      <app-mention-picker
        [ids]="mentionIds"
        [project]="projectName()"
        [choices]="choices()!"
        [chosen]="chosen()"
        (chose)="mention($event)"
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
  /** A release's description (code-and-releases design, "The release page"): an empty first line above the loaded text, the caret in it and this hint over it ("One line on what it brings"), so the draft carries no blank line of its own. Null on an issue: nothing changes. The line is not an edit; left empty it is not saved. */
  readonly leadLine = input<string | null>(null);
  /** Where a file put in this text goes (attachments design): the description (in the New issue dialog too, kept unsent till the issue is created; any file but a picture outside the text), a comment being written (any file but a picture as a row under it) or a comment's edit; null where the text takes no file. */
  readonly files = input<FileTarget | null>(null);
  /** The @ picker: off in a reply to a customer (Customer Service design: a reply mentions nobody), where @ stays text. */
  readonly mentions = input(true);
  /** The toolbar's few tools (`DescriptionToolbar.slim`): the portal's. */
  readonly slim = input(false);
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
  protected readonly underCaret = UNDER_CARET;
  protected readonly pickerMargin = PICKER_MARGIN;
  /** The issue whose text this is (the page, the pane or the modal provide its store): its readers are who the @ picker offers. None in the New issue dialog, where @ stays text. */
  private readonly issue = inject(IssueStore, { optional: true });
  private readonly directory = inject(MentionDirectory);
  /** The @ typed and what follows it, its range in the text and what the panel stands under (the typed text's mark, which the panel follows wherever it moves, or the caret's box), while the picker is open. */
  protected readonly picking = signal<{
    query: string;
    range: Range;
    at: Element | { x: number; y: number; width: number; height: number };
  } | null>(null);
  protected readonly chosen = signal(0);
  protected readonly mentionIds = `wl-mention-${++editors}`;
  protected readonly projectName = computed(() => this.issue?.project()?.name ?? '');
  /** The assignee, then the issue's writers (its reporter, then whoever commented, newest first): first in the picker. */
  private readonly first = computed(() => {
    const issue = this.issue?.issue();
    const writers = (this.issue?.activity() ?? []).flatMap((entry) =>
      entry.type === 'comment' ? [entry.author.id] : [],
    );
    return [issue?.assignee?.id, issue?.reporter.id, ...writers].filter((id): id is string => !!id);
  });
  protected readonly choices = computed(() => {
    const picking = this.picking();
    if (!picking || !this.issue) return null;
    return mentionChoices(
      picking.query,
      this.issue.people(),
      this.first(),
      this.directory.people(),
    );
  });
  protected readonly sourceLabel = $localize`Description, Markdown source`;
  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly toolbar = viewChild(DescriptionToolbar);
  private readonly pickerPanel = viewChild<CdkConnectedOverlay>('pickerPanel');
  private readonly sourceField = viewChild<ElementRef<HTMLTextAreaElement>>('sourceField');
  private base: Baseline | null = null;
  /** The Markdown last sent (or loaded): what `value` is compared with. */
  private sent = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wantsFocus = false;
  /** The Markdown as it was when the source mode opened: the endings the text area's LF are given back from. */
  private sourceFrom = '';
  private readonly injector = inject(Injector);
  private readonly store = inject(AttachmentsStore, { optional: true });
  protected readonly accept = ATTACHMENT_ACCEPT;
  protected readonly filesTarget = computed(() => (this.store ? this.files() : null));
  /** The views of the files' pictures in the text, drawn again whenever a file's state may have changed. */
  private readonly redraws = new Set<() => void>();
  /** The open editor's card (the description's, the comment being written): the drop veil raises all of it. */
  private card: Element | null = null;
  /** A file dropped on the card but off the text (its head, toolbar or foot) goes into the text at its end, as the raised card said; a drop on the text was taken by `handleDrop` first. Heard before the document's veil, which would attach it to the issue. */
  private readonly cardDrop = (event: Event) => {
    const dropped = [...((event as DragEvent).dataTransfer?.files ?? [])];
    if (event.defaultPrevented || !this.takeFiles(dropped)) return;
    event.preventDefault();
  };

  constructor() {
    const onHide = () => this.flush();
    afterNextRender(() => this.create());
    addEventListener('pagehide', onHide);
    inject(DestroyRef).onDestroy(() => {
      this.card?.removeEventListener('drop', this.cardDrop);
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
    // A file's upload moved on, landed, stopped or was deleted: its picture in the text is drawn again.
    effect(() => {
      const store = this.store;
      if (!store) return;
      store.live();
      for (const upload of store.uploads()) {
        upload.progress();
        upload.kept();
      }
      untracked(() => this.redraws.forEach((redraw) => redraw()));
    });
    effect(() => {
      const readOnly = this.readOnly();
      const editor = this.editor();
      if (!editor) return;
      // Read-only, the text stays an editing host, so it keeps its tab stop and its caret (its only focus mark: the text has no ring, the owner's ruling) to read and select by keyboard; the guard below takes no change.
      if (readOnly) editor.view.dom.setAttribute('aria-readonly', 'true');
      else editor.view.dom.removeAttribute('aria-readonly');
    });
    // The picker's panel is placed again whenever what it lists changes: its height changes with the typed letters, and a panel placed once for the whole list could stand over the line being typed, or far above it, once the list was short.
    effect(() => {
      if (!this.choices()) return;
      afterNextRender(() => this.pickerPanel()?.overlayRef?.updatePosition(), {
        injector: this.injector,
      });
    });
    // While the picker is open its panel follows the typed "@…": the text glides as the comment composer opens (a panel placed mid-glide would stand on the line, or away from it once the glide ends), and scrolls inside the pane and the modal, whose scrolls the overlay does not hear. Looked at each frame from the opening, and from any scroll, transition or animation on the page, until it stands still; placed again only when it moved.
    const open = computed(() => !!this.choices());
    effect((onCleanup) => {
      if (!open()) return;
      let frame = 0;
      // The text scrolled the caret into view as the @ was typed, where the gliding line stood then: at the first rest after the opening, a line the glide carried out of the window is brought back into it, as typing would. Once per opening, so a line the person scrolls away later stays where they put it.
      let bring = true;
      const follow = () => {
        cancelAnimationFrame(frame);
        let was = '';
        let still = 0;
        const look = () => {
          const at = untracked(this.picking)?.at;
          if (!(at instanceof Element)) return;
          const { left, top, bottom } = at.getBoundingClientRect();
          const now = `${left} ${top} ${bottom}`;
          if (now !== was) {
            this.pickerPanel()?.overlayRef?.updatePosition();
            was = now;
            still = 0;
          } else if (++still > 1) {
            if (!bring) return;
            bring = false;
            if (top >= 0 && bottom <= innerHeight) return;
            this.editor()?.commands.scrollIntoView();
          }
          frame = requestAnimationFrame(look);
        };
        frame = requestAnimationFrame(look);
      };
      const moves = ['scroll', 'transitionrun', 'transitionstart', 'animationstart'];
      for (const name of moves) document.addEventListener(name, follow, { capture: true });
      follow();
      onCleanup(() => {
        cancelAnimationFrame(frame);
        for (const name of moves) document.removeEventListener(name, follow, { capture: true });
      });
    });
    // The text keeps the caret while the picker is open and points at its chosen row.
    effect(() => {
      const dom = this.editor()?.view.dom;
      if (!dom) return;
      if (this.choices()?.offered.length)
        dom.setAttribute('aria-activedescendant', mentionOptionId(this.mentionIds, this.chosen()));
      else dom.removeAttribute('aria-activedescendant');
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
      editor.commands.focus(this.leadLine() === null ? 'end' : 'start');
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
    const lead = untracked(this.leadLine);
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
      extensions: descriptionExtensions(
        [
          keys,
          guard,
          lead === null
            ? Placeholder.configure({ placeholder: this.placeholder() })
            : Placeholder.configure({
                placeholder: ({ pos }) => (pos === 0 ? lead : ''),
                showOnlyCurrent: false,
              }),
          mentionPicking({
            // Without the readers (their read failed) the picker would name readers as people who cannot open the project: @ stays text.
            allowed: () =>
              this.mentions() &&
              !!this.issue?.project() &&
              !!this.issue.people().length &&
              !refused(),
            naming: (query) => stillNaming(query, this.issue?.people() ?? []),
            show: (query, range, at) => {
              const before = this.picking();
              if (!before) void this.directory.ask();
              if (before?.query !== query) this.chosen.set(0);
              const box = at instanceof Element ? at : (at ?? new DOMRect());
              this.picking.set({
                query,
                range,
                at:
                  box instanceof Element
                    ? box
                    : { x: box.left, y: box.top, width: box.width, height: box.height },
              });
            },
            hide: () => this.picking.set(null),
            key: (event) => this.pickerKey(event),
          }),
        ],
        this.drawing(),
      ),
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
        // A pasted or dropped file lands in the text, at the caret or the pointer (attachments design, "Adding a file").
        handlePaste: (_view, event) => {
          const pasted = pastedFiles(event);
          if (pasted.length && this.takesFiles()) {
            event.preventDefault();
            this.insertFiles(pasted, null);
            return true;
          }
          const text = event.clipboardData?.getData('text/plain');
          const html = event.clipboardData?.getData('text/html');
          if (!text || editor.isActive('codeBlock') || editor.isActive('rawMarkdown')) return false;
          if ((html && FORMATTED_HTML.test(html)) || !LOOKS_LIKE_MARKDOWN.test(text)) return false;
          return editor.chain().focus().insertContent(pastedNodes(editor, text)).run();
        },
        handleDrop: (view, event) => {
          const dropped = [...(event.dataTransfer?.files ?? [])];
          if (!dropped.length || !this.takesFiles()) return false;
          event.preventDefault();
          this.insertFiles(
            dropped,
            view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null,
          );
          return true;
        },
      },
      onTransaction: () => this.state.update((count) => count + 1),
      onUpdate: () => this.rest(),
      onBlur: () => {
        this.flush();
        // Leaving the text closes the picker (a press on its rows keeps the caret, so never this).
        if (this.picking()) exitSuggestion(editor.view, MENTION_PICKER);
      },
    });
    this.base = loadDescription(editor, this.value());
    this.sent = this.value();
    this.lead(editor);
    this.editor.set(editor);
    this.card = this.host.nativeElement.closest('app-comment-composer, app-description-card');
    this.card?.addEventListener('drop', this.cardDrop);
    if (this.wantsFocus) {
      this.wantsFocus = false;
      editor.commands.focus(lead === null ? 'end' : 'start');
    }
  }

  /** How the schema's image draws a file of the issue; none without the issue's files. */
  private drawing(): FileDrawing | undefined {
    const store = this.store;
    if (!store) return undefined;
    return {
      state: (id) => {
        const upload = untracked(store.uploads).find((each) => each.id === id);
        if (upload)
          return {
            upload: {
              preview: upload.preview,
              progress: untracked(upload.progress),
              kept: untracked(upload.kept),
            },
          };
        return untracked(store.live).has(id) ? 'live' : 'none';
      },
      watch: (redraw) => {
        this.redraws.add(redraw);
        return () => this.redraws.delete(redraw);
      },
    };
  }

  /** Files dropped or pasted off the text (the card's head or foot, the New issue dialog's other parts) go in at its end; false when this text takes none now. */
  takeFiles(files: readonly File[]): boolean {
    const editor = this.editor();
    if (!files.length || !editor || !this.takesFiles(true)) return false;
    if (!this.source()) editor.commands.focus('end');
    // With the Markdown source shown, files that never go into the text (a row under it, the issue's strip) are taken as with the editor shown; a picture, or a comment edit's link, is not, and then none of them is, so the caller's words or the issue's veil take them all (files-d review minor 8).
    else if (!files.every((file) => this.outsideText(file))) return false;
    this.insertFiles(files, null);
    return true;
  }

  /** `source`: also while the Markdown source is shown, for files that stand outside the text. */
  private takesFiles(source = false): boolean {
    return !!this.filesTarget() && !this.readOnly() && !this.locked() && (source || !this.source());
  }

  /** A file that stands outside the text (`insertFiles`): any but a picture, except in a comment's edit, which links it in its text. */
  private outsideText(file: File): boolean {
    const kind = kindByName(file.name);
    return this.filesTarget() !== 'edit' && (kind ? lookOf(kind) : 'file') !== 'image';
  }

  protected picked(picker: HTMLInputElement): void {
    if (this.takesFiles()) this.insertFiles([...(picker.files ?? [])], null);
    picker.value = '';
  }

  /** Sends the files (checked first; a refusal goes in this editor's foot) and puts each picture in the text at `at`, else at the caret, under its final address from the first moment. Any other file stands outside the text: a row under a comment being written or the New issue dialog's description, the strip on the issue (`AttachmentsStore.send`; "Added **name**" says it when its row is out of sight); only a comment's edit takes it as a link with its name. A stopped or failed upload takes its picture or link out again. */
  insertFiles(list: readonly File[], at: number | null): void {
    const editor = this.editor();
    const target = this.filesTarget();
    if (!editor || !this.store || !target) return;
    const content: JSONContent[] = [];
    const uploads = this.store.attach(list, target);
    this.store.sayUnseen(uploads.filter((upload) => upload.target === 'issue'));
    for (const upload of uploads) {
      const src = attachmentPath(upload.id);
      if (upload.look === 'image')
        content.push({ type: 'image', attrs: { src, alt: upload.name } });
      else if (target === 'edit')
        content.push(
          { type: 'text', text: upload.name, marks: [{ type: 'link', attrs: { href: src } }] },
          { type: 'text', text: ' ' },
        );
      else continue;
      void upload.done.then((stored) => stored || this.dropFile(src));
    }
    if (!content.length) return;
    const chain = editor.chain().focus();
    (at === null ? chain.insertContent(content) : chain.insertContentAt(at, content)).run();
  }

  /** Takes a file's picture and links out of the text. */
  private dropFile(src: string): void {
    const editor = this.editor();
    if (!editor || editor.isDestroyed) return;
    const ranges: [number, number][] = [];
    editor.state.doc.descendants((node, pos) => {
      if (
        (node.type.name === 'image' && node.attrs['src'] === src) ||
        (node.isText &&
          node.marks.some((mark) => mark.type.name === 'link' && mark.attrs['href'] === src))
      )
        ranges.push([pos, pos + node.nodeSize]);
    });
    if (!ranges.length) return;
    const tr = editor.state.tr;
    for (const [from, to] of ranges.reverse()) tr.delete(from, to);
    editor.view.dispatch(tr);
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
    this.lead(editor);
    this.state.update((count) => count + 1);
  }

  /** With `leadLine`, an empty first paragraph above a loaded text and the caret in it; not an edit (no update, nothing to undo), and an empty text keeps its one paragraph. */
  private lead(editor: Editor): void {
    if (untracked(this.leadLine) === null || editor.isEmpty) return;
    const { tr, schema } = editor.state;
    tr.insert(0, schema.nodes['paragraph']!.create());
    tr.setSelection(TextSelection.create(tr.doc, 1));
    editor.view.dispatch(
      tr.setMeta(LOADING, true).setMeta('addToHistory', false).setMeta('preventUpdate', true),
    );
  }

  /** ↑ ↓ choose, Enter or Tab inserts the chosen person; with nobody offered, and with a modifier, the keys are the text's. Escape is the picker plugin's own: it closes the picker only. */
  private pickerKey(event: KeyboardEvent): boolean {
    const offered = this.choices()?.offered ?? [];
    if (!offered.length || event.altKey || event.ctrlKey || event.metaKey) return false;
    const last = offered.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        this.chosen.update((at) => Math.min(at + 1, last));
        return true;
      case 'ArrowUp':
        this.chosen.update((at) => Math.max(at - 1, 0));
        return true;
      case 'Enter':
      case 'Tab': {
        if (event.shiftKey) return false;
        const person = offered[Math.min(this.chosen(), last)];
        if (person) this.mention(person);
        return true;
      }
      default:
        return false;
    }
  }

  /** Puts the person in place of the @ and what was typed after it: one mention, labelled with their name, and a space. */
  protected mention(person: PersonRef): void {
    const editor = this.editor();
    const picking = this.picking();
    if (!editor || !picking) return;
    editor
      .chain()
      .focus()
      .insertContentAt(picking.range, [
        { type: 'mention', attrs: { id: person.id, label: person.name } },
        { type: 'text', text: ' ' },
      ])
      .run();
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
