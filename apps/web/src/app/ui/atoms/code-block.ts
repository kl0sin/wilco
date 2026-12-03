import {
  Component,
  DOCUMENT,
  ElementRef,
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
import { announcePolitely } from './announce';
import { CopyButton } from './copy-button';
import { Icon, type IconName } from './icon';

/** Text a person pastes somewhere (controls mockup; docs/design/design-system.md 5.5 Code block): a region named by `label`, a bar with where the text goes (`caption`) and its own Copy ("Copy <label>"), and the code in a `pre` that keeps its lines as they are and scrolls sideways inside itself, never the page, or with `wrap` wraps them so all of a line shows; the `pre` takes focus, so a keyboard can scroll it. A `prompt` draws "$ " before a command, which is never copied. When copying fails, the code is selected and the block says how to copy it by hand. */
@Component({
  selector: 'app-code-block',
  imports: [CopyButton, Icon],
  template: `
    <div class="block" role="region" [attr.aria-label]="label()">
      <div class="bar">
        <span class="caption">
          @if (caption(); as caption) {
            <app-icon [name]="captionIcon()" [size]="12" />{{ caption }}
          }
        </span>
        <app-copy-button
          size="sm"
          [confirm]="'start'"
          [text]="code()"
          [label]="copyAs() ?? copyLabel()"
          (failed)="selectByHand()"
          (copied)="failed.set(false); copied.emit()"
        />
      </div>
      <pre
        class="code"
        [class.wrap]="wrap()"
        tabindex="0"
      ><span class="prompt" aria-hidden="true">{{ prompt() ? '$ ' : '' }}</span><span #text>{{ code() }}</span></pre>
    </div>
    @if (failed()) {
      <p class="failed" i18n>Copy did not work. The text is selected: press Ctrl+C or ⌘C.</p>
    }
  `,
  styles: `
    :host {
      --code-bar-height: 34px;
      display: block;
      min-inline-size: 0;
    }
    .block {
      border-radius: var(--radius-panel);
      background: var(--canvas);
      box-shadow: var(--ring-hairline);
    }
    .bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-12);
      min-block-size: var(--code-bar-height);
      padding-block: var(--space-6) 0;
      padding-inline: var(--space-14) var(--space-6);
    }
    .caption {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      min-inline-size: 0;
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
      overflow-wrap: anywhere;
    }
    .code {
      margin: 0;
      padding: var(--space-8) var(--space-14) var(--space-14);
      overflow-x: auto;
      white-space: pre;
      border-end-start-radius: var(--radius-panel);
      border-end-end-radius: var(--radius-panel);
      font-family: var(--font-mono);
      font-size: var(--fs-mono-md);
      line-height: var(--lh-mono-md);
      font-stretch: var(--stretch-mono);
      font-variant-numeric: tabular-nums;
      color: var(--text);
    }
    /* A line to paste whole: wrapped where it must, so every part of it shows at any width; the copy is the text as it is. */
    .code.wrap {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    /* Inside the block's edge: the ring belongs to the code a keyboard scrolls. */
    .code:focus-visible {
      outline-offset: var(--focus-offset-inset);
    }
    .code ::selection {
      background: var(--selection);
    }
    .prompt {
      color: var(--text3);
      user-select: none;
    }
    .failed {
      margin-block: var(--space-8) 0;
      margin-inline: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-ui);
      color: var(--text);
    }
  `,
})
export class CodeBlock {
  readonly code = input.required<string>();
  /** Names the region and its Copy: "Claude Code command" makes "Copy Claude Code command". */
  readonly label = input.required<string>();
  /** Where the text goes, shown in the bar: "Terminal", "~/.zshrc". */
  readonly caption = input<string>();
  readonly prompt = input(false, { transform: (value: boolean | '') => value !== false });
  /** Wraps long lines instead of scrolling sideways, so a person sees the whole of what they copy ("Connect your assistant"). */
  readonly wrap = input(false, { transform: (value: boolean | '') => value !== false });
  /** The caption's icon: a terminal for a command, a copy icon for a line to paste. */
  readonly captionIcon = input<IconName>('terminal');
  /** A copy of this code failed elsewhere (a button that copies it without the block): the code is selected and the block says how to copy by hand, as after its own failure. A count of those failures selects it again at each new one. */
  readonly selected = input<boolean | number>(false);
  /** The name of the block's own Copy where "Copy <label>" would repeat the name of the button beside it ("Copy again"). */
  readonly copyAs = input<string | null>(null);
  /** The text went to the clipboard (the connect page starts waiting for the assistant then). */
  readonly copied = output<void>();
  protected readonly failed = signal(false);
  private readonly text = viewChild.required<ElementRef<HTMLElement>>('text');
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  protected readonly copyLabel = computed(() => $localize`Copy ${this.label()}:what:`);

  constructor() {
    effect(() => {
      if (this.selected())
        untracked(() => afterNextRender(() => this.selectByHand(), { injector: this.injector }));
    });
  }

  protected selectByHand(): void {
    const range = this.document.createRange();
    range.selectNodeContents(this.text().nativeElement);
    const selection = this.document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    this.failed.set(true);
    announcePolitely(
      this.injector,
      $localize`Copy did not work. The text is selected: press Ctrl+C or ⌘C.`,
    );
  }
}
