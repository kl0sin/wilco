import { CdkConnectedOverlay, type ConnectedPosition } from '@angular/cdk/overlay';
import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import type { Editor } from '@tiptap/core';
import { FormatIcon, type FormatIconName } from '../ui/atoms/format-icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { shortcutAria, shortcutCaps } from '../ui/atoms/shortcut';

interface Tool {
  readonly id: string;
  readonly icon: FormatIconName;
  readonly label: string;
  /** `Mod Shift S`: drawn in the tooltip, said with `aria-keyshortcuts`. */
  readonly keys: string;
  readonly group: number;
  /** In the group pushed to the bar's far end. */
  readonly end?: boolean;
  readonly run?: (editor: Editor) => unknown;
  readonly active?: (editor: Editor) => boolean;
  readonly can?: (editor: Editor) => boolean;
}

/** The design's list, in its order (2026-11-24, "The design"): marks, link, two heading levels, lists, quote and code block; undo, redo and the quiet Markdown source at the end. */
const TOOLS: readonly Tool[] = [
  {
    id: 'bold',
    icon: 'bold',
    label: $localize`Bold`,
    keys: 'Mod B',
    group: 0,
    run: (e) => e.chain().focus().toggleBold().run(),
    active: (e) => e.isActive('bold'),
    can: (e) => e.can().toggleBold(),
  },
  {
    id: 'italic',
    icon: 'italic',
    label: $localize`Italic`,
    keys: 'Mod I',
    group: 0,
    run: (e) => e.chain().focus().toggleItalic().run(),
    active: (e) => e.isActive('italic'),
    can: (e) => e.can().toggleItalic(),
  },
  {
    id: 'strike',
    icon: 'strike',
    label: $localize`Strikethrough`,
    keys: 'Mod Shift S',
    group: 0,
    run: (e) => e.chain().focus().toggleStrike().run(),
    active: (e) => e.isActive('strike'),
    can: (e) => e.can().toggleStrike(),
  },
  {
    id: 'code',
    icon: 'code',
    label: $localize`Code`,
    keys: 'Mod E',
    group: 0,
    run: (e) => e.chain().focus().toggleCode().run(),
    active: (e) => e.isActive('code'),
    can: (e) => e.can().toggleCode(),
  },
  {
    id: 'link',
    icon: 'link',
    label: $localize`Link`,
    keys: 'Mod K',
    group: 0,
    active: (e) => e.isActive('link'),
    can: (e) => !e.isActive('codeBlock') && !e.isActive('rawMarkdown'),
  },
  {
    id: 'h2',
    icon: 'heading-2',
    label: $localize`Heading`,
    keys: 'Mod Alt 2',
    group: 1,
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
    active: (e) => e.isActive('heading', { level: 2 }),
    can: (e) => e.can().toggleHeading({ level: 2 }),
  },
  {
    id: 'h3',
    icon: 'heading-3',
    label: $localize`Subheading`,
    keys: 'Mod Alt 3',
    group: 1,
    run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
    active: (e) => e.isActive('heading', { level: 3 }),
    can: (e) => e.can().toggleHeading({ level: 3 }),
  },
  {
    id: 'bullets',
    icon: 'bullets',
    label: $localize`Bulleted list`,
    keys: 'Mod Shift 8',
    group: 2,
    run: (e) => e.chain().focus().toggleBulletList().run(),
    active: (e) => e.isActive('bulletList'),
    can: (e) => e.can().toggleBulletList(),
  },
  {
    id: 'numbers',
    icon: 'numbers',
    label: $localize`Numbered list`,
    keys: 'Mod Shift 7',
    group: 2,
    run: (e) => e.chain().focus().toggleOrderedList().run(),
    active: (e) => e.isActive('orderedList'),
    can: (e) => e.can().toggleOrderedList(),
  },
  {
    id: 'tasks',
    icon: 'tasks',
    label: $localize`Task list`,
    keys: 'Mod Shift 9',
    group: 2,
    run: (e) => e.chain().focus().toggleTaskList().run(),
    active: (e) => e.isActive('taskList'),
    can: (e) => e.can().toggleTaskList(),
  },
  {
    id: 'quote',
    icon: 'quote',
    label: $localize`Quote`,
    keys: 'Mod Shift B',
    group: 3,
    run: (e) => e.chain().focus().toggleBlockquote().run(),
    active: (e) => e.isActive('blockquote'),
    can: (e) => e.can().toggleBlockquote(),
  },
  {
    id: 'code-block',
    icon: 'code-block',
    label: $localize`Code block`,
    keys: 'Mod Alt C',
    group: 3,
    run: (e) => e.chain().focus().toggleCodeBlock().run(),
    active: (e) => e.isActive('codeBlock'),
    can: (e) => e.can().toggleCodeBlock(),
  },
  // Attach a file (attachments design): into the text, as a paste or a drop; only where the editor takes files.
  {
    id: 'attach',
    icon: 'clip',
    label: $localize`Attach a file`,
    keys: '',
    group: 5,
  },
  {
    id: 'undo',
    icon: 'undo',
    label: $localize`Undo`,
    keys: 'Mod Z',
    group: 4,
    end: true,
    run: (e) => e.chain().focus().undo().run(),
    can: (e) => e.can().undo(),
  },
  {
    id: 'redo',
    icon: 'redo',
    label: $localize`Redo`,
    keys: 'Mod Shift Z',
    group: 4,
    end: true,
    run: (e) => e.chain().focus().redo().run(),
    can: (e) => e.can().redo(),
  },
  {
    id: 'source',
    icon: 'markdown',
    label: $localize`Markdown source`,
    keys: '',
    group: 4,
    end: true,
  },
];

/** The slim set's tools (`DescriptionToolbar.slim`). */
const SLIM: ReadonlySet<string> = new Set([
  'bold',
  'italic',
  'link',
  'bullets',
  'numbers',
  'attach',
]);

/** Tooltips sit above their button, or below when there is no room. */
const ABOVE: ConnectedPosition[] = [
  { originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom', offsetY: -6 },
  { originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top', offsetY: 6 },
];

/** The description editor's toolbar (prototype.html): quiet icon buttons on a 30 px grid in groups split by a hairline, one tab stop that the arrow keys, Home and End move and Alt+F10 reaches from anywhere in the text (said in its description), pressed states, and a tooltip with the action and its keys in this platform's words on hover and on keyboard focus. A press keeps the editor's selection and focus. Undo, Redo and Markdown source sit at the end; in source mode only Markdown source stays. Sends what was pressed; runs the editor's commands itself. */
@Component({
  selector: 'app-description-toolbar',
  imports: [CdkConnectedOverlay, FormatIcon, KeyCap],
  host: {
    role: 'toolbar',
    '[attr.aria-label]': 'label',
    'aria-keyshortcuts': 'Alt+F10',
    '[attr.aria-description]': 'description',
    '[attr.aria-disabled]': "readOnly() ? 'true' : null",
    '(keydown)': 'key($event)',
    '(mousedown)': 'hold($event)',
    '(scroll)': 'tip.set(null)',
  },
  template: `
    @let tools = shown();
    @for (tool of tools; track tool.id; let i = $index) {
      @if (i > 0 && tool.group !== tools[i - 1]?.group && !tool.end) {
        <span class="sep" aria-hidden="true"></span>
      }
      <button
        #button
        type="button"
        class="tool"
        [class.end]="tool.id === 'undo'"
        [attr.data-tool]="tool.id"
        [attr.aria-label]="tool.label"
        [attr.aria-pressed]="pressed(tool)"
        [attr.aria-keyshortcuts]="tool.keys ? aria(tool.keys) : null"
        [disabled]="!can(tool)"
        [tabIndex]="tool.id === stop() ? 0 : -1"
        (click)="press(tool, button)"
        (pointerenter)="tip.set({ tool, at: button })"
        (pointerleave)="tip.set(null)"
        (focus)="focused(tool, button)"
        (blur)="tip.set(null)"
      >
        <app-format-icon [name]="tool.icon" />
      </button>
    }
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="tip()?.at ?? host"
      [cdkConnectedOverlayOpen]="!!tip()"
      [cdkConnectedOverlayPositions]="above"
    >
      @if (tip(); as shown) {
        <span class="tip" role="tooltip"
          >{{ shown.tool.label }}
          @for (cap of caps(shown.tool.keys); track $index) {
            <app-key-cap [key]="cap" />
          }
        </span>
      }
    </ng-template>
  `,
  styles: `
    :host {
      --tool: 30px;
      --tool-rule: 1px;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: var(--space-2);
      position: sticky;
      inset-block-start: var(--editor-bar-top, 0);
      z-index: var(--z-content);
      block-size: var(--editor-bar);
      margin-inline: var(--editor-bar-margin, 0);
      background: var(--card);
      overflow-x: auto;
      scrollbar-width: none;
      box-shadow: var(--divider-below);
    }
    :host::-webkit-scrollbar {
      display: none;
    }
    .tool {
      flex: none;
      display: grid;
      place-items: center;
      inline-size: var(--tool);
      block-size: var(--tool);
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: var(--text3);
      cursor: pointer;
      transition: var(--transition-colors);
    }
    .tool:hover:not(:disabled) {
      background: var(--hover);
      color: var(--text);
    }
    .tool[aria-pressed='true'] {
      background: var(--press);
      color: var(--text);
      box-shadow: var(--ring-hairline);
    }
    .tool:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .tool:focus-visible {
      outline-offset: var(--focus-offset-inset);
    }
    .sep {
      flex: none;
      inline-size: var(--tool-rule);
      block-size: var(--space-18);
      margin-inline: var(--space-4);
      background: var(--hairline2);
    }
    .end {
      margin-inline-start: auto;
    }
    .tip {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      padding: var(--space-4) var(--space-8);
      border-radius: var(--radius-md);
      background: var(--ink);
      color: var(--on-ink);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-ui);
      white-space: nowrap;
      pointer-events: none;
    }
    /* At 390 the bar scrolls inside itself; its far end fades so the cut reads as more. */
    @media (width < 640px) {
      :host {
        mask-image: linear-gradient(
          to right,
          var(--text) calc(100% - var(--space-28)),
          transparent
        );
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      :host {
        mask-image: linear-gradient(
          to right,
          var(--text) calc(100% - var(--space-28)),
          transparent
        );
      }
    }
  `,
})
export class DescriptionToolbar {
  /** Null until the editor is made: every button is then disabled. */
  readonly editor = input.required<Editor | null>();
  /** Counts the editor's transactions, so pressed and disabled states are read again. */
  readonly state = input(0);
  readonly source = input(false);
  readonly readOnly = input(false);
  /** The clip tool is offered: the editor takes files here. */
  readonly attach = input(false);
  /** Link was pressed: the popover opens at this button. */
  readonly link = output<HTMLElement>();
  /** Attach a file was pressed: the editor opens the picker. */
  readonly attachPressed = output();
  readonly sourceToggled = output();
  /** Escape in the toolbar: back to the text. */
  readonly back = output();
  /** Ctrl/⌘+Enter on a button: save or create, as from the text. */
  readonly commit = output();
  /** The portal's few tools (Customer Service, the owner's choice of 2026-12-17): Bold, Italic, Link and the two lists; the team's editor keeps them all. The editor itself is the same, so its keys and Markdown shortcuts still work. */
  readonly slim = input(false);
  /** The buttons drawn: the clip only where the editor takes files, the few where `slim`. */
  protected readonly shown = computed(() =>
    TOOLS.filter(
      (tool) => (tool.id !== 'attach' || this.attach()) && (!this.slim() || SLIM.has(tool.id)),
    ),
  );
  protected readonly label = $localize`Formatting`;
  protected readonly description = $localize`Alt+F10 in the text comes here, Escape goes back.`;
  protected readonly above = ABOVE;
  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly tip = signal<{ tool: Tool; at: HTMLElement } | null>(null);
  private readonly chosen = signal(TOOLS[0]?.id ?? '');
  /** The tab stop: the last button pressed or arrived at, or the first drawn one that can be pressed. */
  protected readonly stop = computed(() => {
    const tools = this.shown();
    const chosen = tools.find((tool) => tool.id === this.chosen());
    if (chosen && this.can(chosen)) return chosen.id;
    return tools.find((tool) => this.can(tool))?.id ?? '';
  });

  protected aria = (keys: string) => shortcutAria(keys);
  protected caps = (keys: string) => (keys ? shortcutCaps(keys) : []);

  protected pressed(tool: Tool): 'true' | 'false' | null {
    this.state();
    if (tool.id === 'source') return this.source() ? 'true' : 'false';
    const editor = this.editor();
    if (!tool.active) return null;
    return editor && !this.source() && tool.active(editor) ? 'true' : 'false';
  }

  protected can(tool: Tool): boolean {
    this.state();
    const editor = this.editor();
    if (!editor || this.readOnly()) return false;
    if (tool.id === 'source') return true;
    if (this.source()) return false;
    return tool.can ? tool.can(editor) : true;
  }

  protected press(tool: Tool, button: HTMLElement): void {
    this.chosen.set(tool.id);
    const editor = this.editor();
    if (!editor) return;
    if (tool.id === 'link') this.link.emit(button);
    else if (tool.id === 'attach') this.attachPressed.emit();
    else if (tool.id === 'source') this.sourceToggled.emit();
    else tool.run?.(editor);
  }

  protected focused(tool: Tool, button: HTMLElement): void {
    if (button.matches(':focus-visible')) this.tip.set({ tool, at: button });
  }

  /** Keeps the editor's selection: a press on the bar never takes focus out of the text. */
  protected hold(event: MouseEvent): void {
    if ((event.target as Element).closest('.tool')) event.preventDefault();
  }

  /** Focus on the tab stop: Alt+F10 from the text. */
  focusStop(): void {
    this.host.nativeElement
      .querySelector<HTMLButtonElement>(`[data-tool="${this.stop()}"]`)
      ?.focus();
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.commit.emit();
      return;
    }
    if (event.key === 'Escape') {
      if (this.tip()) {
        this.tip.set(null);
        event.stopPropagation();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.back.emit();
      return;
    }
    const live = [
      ...this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.tool:not(:disabled)'),
    ];
    const at = live.indexOf(document.activeElement as HTMLButtonElement);
    const steps: Record<string, number> = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: live.length - 1,
    };
    const go = steps[event.key];
    if (go === undefined || at < 0 || !live.length) return;
    event.preventDefault();
    const next = live[(go + live.length) % live.length];
    if (!next) return;
    this.chosen.set(next.dataset['tool'] ?? '');
    next.tabIndex = 0;
    next.focus();
  }
}
