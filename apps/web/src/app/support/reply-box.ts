import {
  Component,
  ElementRef,
  booleanAttribute,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import { PortalFiles, type PortalFileLine } from './message-entry';
import { PortalGlyph } from './portal-glyph';

/** Files chosen in a form, before they are sent: each with a key of its own, so two of one name are two lines. */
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
      problem: null,
      again: false,
      removable: true,
    })),
  );

  add(files: FileList | null): void {
    const added = [...(files ?? [])].map((file) => ({ key: `chosen-${++this.next}`, file }));
    this.list.update((list) => [...list, ...added]);
  }

  remove(key: string): void {
    this.list.update((list) => list.filter((each) => each.key !== key));
  }

  files(): File[] {
    return this.list().map((each) => each.file);
  }

  clear(): void {
    this.list.set([]);
  }
}

/** The reply box under a request's conversation (customer-service prototype, screen 4): "Add a message", a line that says where the request stands, the text, Attach files and Send. A blank message is refused beside the field. Emits the text and the files; the page sends them and calls `clear()` once they went. */
@Component({
  selector: 'app-reply-box',
  imports: [ButtonDirective, FormField, InputDirective, PortalFiles, PortalGlyph],
  template: `
    <form novalidate (submit)="submit($event)">
      <app-form-field #field label="Add a message" i18n-label [hint]="say()" [error]="error()">
        <textarea
          #text
          appInput
          name="reply"
          rows="4"
          [value]="draft()"
          (input)="draft.set(text.value); error.set(null)"
        ></textarea>
      </app-form-field>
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
      --reply-height: 112px;
      display: block;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
    }
    textarea {
      --input-height: auto;
      min-block-size: var(--reply-height);
      resize: vertical;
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
  readonly sent = output<{ text: string; files: File[] }>();
  protected readonly draft = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly chosen = new ChosenFiles();
  protected readonly filesLabel = $localize`Files to send`;
  private readonly field = viewChild.required<FormField>('field');
  private readonly text = viewChild.required<ElementRef<HTMLTextAreaElement>>('text');

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    const text = this.text().nativeElement.value.trim();
    if (!text) {
      this.error.set($localize`Write your message first.`);
      this.field().focus();
      return;
    }
    this.sent.emit({ text, files: this.chosen.files() });
  }

  /** Empties the box once its message went. */
  clear(): void {
    this.draft.set('');
    this.text().nativeElement.value = '';
    this.chosen.clear();
  }
}
