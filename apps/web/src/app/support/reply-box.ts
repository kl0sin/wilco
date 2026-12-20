import {
  Component,
  booleanAttribute,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { kindByName, sizeWords } from '@wilco/contracts';
import { DescriptionField } from '../issues/description-field';
import { dropDraft, keepDraft, readDraft } from '../session/drafts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { PortalFiles, type PortalFileLine } from './message-entry';
import { PortalGlyph } from './portal-glyph';

// The team's words for a file it refuses (attachments.store.ts, which the portal never imports: it reaches the team's API).
const NOT_ALLOWED = $localize`This kind is not allowed.`;
const tooLarge = (max: number) => $localize`Too large: ${sizeWords(max)}:limit: at most.`;

/** Files chosen in a form, before they are sent: each with a key of its own, so two of one name are two lines. Each is checked as it is chosen, as the team's app checks a file (the kind by its name, the size against `max`, the install's limit once the portal said it): one that would be refused says why in its row and is never sent, so a sent request shows only what was sent (role scan 2026-12-20). The server checks both again by the bytes. */
export class ChosenFiles {
  private next = 0;
  readonly list = signal<readonly { key: string; file: File }[]>([]);
  readonly lines = computed<PortalFileLine[]>(() =>
    this.list().map(({ key, file }) => ({
      key,
      name: file.name,
      size: file.size,
      href: null,
      progress: null,
      problem: this.problem(file),
      again: false,
      removable: true,
    })),
  );

  constructor(private readonly max: () => number | null = () => null) {}

  add(files: FileList | null): void {
    const added = [...(files ?? [])].map((file) => ({ key: `chosen-${++this.next}`, file }));
    this.list.update((list) => [...list, ...added]);
  }

  remove(key: string): void {
    this.list.update((list) => list.filter((each) => each.key !== key));
  }

  /** The files to send: those that passed the check. */
  files(): File[] {
    return this.list()
      .map((each) => each.file)
      .filter((file) => !this.problem(file));
  }

  private problem(file: File): string | null {
    if (!kindByName(file.name)) return NOT_ALLOWED;
    const max = this.max();
    return max !== null && file.size > max ? tooLarge(max) : null;
  }

  clear(): void {
    this.list.set([]);
  }
}

/** The reply box under a request's conversation (customer-service prototype, screen 4): "Add a message", a line that says where the request stands, the text in the team's description editor (owner, 2026-12-17: Markdown, no mentions, the few tools, files through Attach files only), Attach files and Send (or Ctrl/⌘+Enter). A blank message is refused under the field. What is typed is kept in the tab as a draft (`keep`: the person and the place), so leaving the page loses nothing (customer review I1). Emits the text and the files; the page sends them and calls `clear()` once they went, which drops the draft. */
@Component({
  selector: 'app-reply-box',
  imports: [ButtonDirective, DescriptionField, Icon, PortalFiles, PortalGlyph],
  template: `
    <form novalidate (submit)="submit($event)">
      <div class="field">
        <p class="wl-label" i18n>Add a message</p>
        <p class="wl-hint">{{ say() }}</p>
        <app-description-field
          #field
          look="comment"
          label="Add a message"
          i18n-label
          placeholder="Write your message"
          i18n-placeholder
          [mentions]="false"
          [slim]="true"
          [locked]="busy()"
          [value]="draft()"
          (valueChange)="type($event)"
          (commit)="submit()"
        />
        @if (error(); as error) {
          <p class="wl-error" role="alert"><app-icon name="warning" [size]="12" />{{ error }}</p>
        }
      </div>
      @if (chosen.lines().length) {
        <app-portal-files
          [files]="chosen.lines()"
          [label]="filesLabel"
          (remove)="chosen.remove($event)"
        />
      }
      @if (refusal(); as refusal) {
        <p class="wl-error" role="alert">{{ refusal }}</p>
      }
      <div class="row">
        <input
          #picker
          class="tw:sr-only"
          type="file"
          multiple
          tabindex="-1"
          aria-hidden="true"
          (change)="chosen.add(picker.files); picker.value = ''"
        />
        <button type="button" appButton="line" size="md" (click)="picker.click()">
          <app-portal-glyph name="clip" /><span i18n>Attach files</span>
        </button>
        <button
          type="submit"
          appButton="ink"
          size="md"
          [busy]="busy()"
          busyLabel="Sending…"
          i18n-busyLabel
          i18n
        >
          Send
        </button>
      </div>
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    .field p {
      margin: 0;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-10);
    }
    .row button[type='submit'] {
      margin-inline-start: auto;
    }
  `,
})
export class ReplyBox {
  /** Where the request stands, under the label. */
  readonly say = input.required<string>();
  readonly busy = input(false, { transform: booleanAttribute });
  /** The server's refusal of the last try, said above the buttons. */
  readonly refusal = input<string | null>(null);
  /** Who writes and where, for the draft kept in the tab; null keeps none. */
  readonly keep = input<readonly [person: string, place: string] | null>(null);
  /** The largest file the install takes (the portal's `maxBytes`), null until it is known. */
  readonly maxBytes = input<number | null>(null);
  readonly sent = output<{ text: string; files: File[] }>();
  protected readonly draft = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly chosen = new ChosenFiles(() => this.maxBytes());
  protected readonly filesLabel = $localize`Files to send`;
  private readonly field = viewChild.required<DescriptionField>('field');

  constructor() {
    // A draft kept for this person and place comes back with the box.
    effect(() => {
      const keep = this.keep();
      const kept = keep ? readDraft(...keep) : null;
      untracked(() => this.draft.set(kept ?? ''));
    });
  }

  protected type(text: string): void {
    this.draft.set(text);
    this.error.set(null);
    const keep = this.keep();
    if (!keep) return;
    if (text.trim()) keepDraft(...keep, text);
    else dropDraft(...keep);
  }

  protected submit(event?: Event): void {
    event?.preventDefault();
    if (this.busy()) return;
    this.field().flush();
    const text = this.draft().trim();
    if (!text) {
      this.error.set($localize`Write your message first.`);
      this.field().focus();
      return;
    }
    this.sent.emit({ text, files: this.chosen.files() });
  }

  /** Empties the box once its message went, and drops its draft. */
  clear(): void {
    this.draft.set('');
    this.chosen.clear();
    const keep = this.keep();
    if (keep) dropDraft(...keep);
  }
}
