import { DatePipe } from '../ui/format/date';
import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import type { ConfigChange } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { Face } from '../ui/atoms/face';
import { PersonLabel } from '../ui/atoms/person-label';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry } from '../ui/atoms/retry';
import { NOW } from '../ui/format/now';
import { EntriesFoot } from '../ui/molecules/entries-foot';
import { PageState } from '../ui/molecules/page-state';
import { changeSentence } from './change-sentence';
import { SettingsStore } from './settings.store';

const MORE_FAILED = $localize`Earlier changes could not be loaded. Try again.`;

/** A project's settings Changes (settings-changes frames 01 to 11; plan M7 Task 23, decision 27): every configuration entry newest first, each the person's face, the sentence `changeSentence` words after their name ("Somebody" with the empty face for a person no longer listed) and the time (with the year for an entry outside the current year), in the history card the issue's activity draws (`.wl-entries`). "Show earlier changes" in the card's foot, without a number, in the shared foot (`app-entries-foot`), keeps its place and focus while the next page loads (and says so politely when the wait lasts); the last page takes it away and focus goes to the first entry that arrived. The first page is read again whenever a settings command was answered (the configuration version moved). Loading shows four skeleton rows; a failed first page the framed failure with Try again. Read the same way by everyone. */
@Component({
  selector: 'app-changes-section',
  imports: [DatePipe, EntriesFoot, Face, PageState, PersonLabel],
  template: `
    <section aria-labelledby="settings-changes-heading">
      <h2 id="settings-changes-heading" class="wl-heading-section" i18n>Changes</h2>
      <p class="lead" i18n>
        Every change to these settings, newest first. Entries cannot be edited or deleted.
      </p>
      @switch (retry.busy() ? 'failed' : state()) {
        @case ('failed') {
          <app-page-state
            look="framed"
            kind="failed"
            message="The changes could not be loaded. Check your connection and try again."
            i18n-message
            [busy]="retry.busy()"
            (retry)="tryAgain()"
          />
        }
        @case ('loading') {
          <app-page-state kind="loading" message="Loading the changes…" i18n-message>
            <ol class="wl-card wl-entries waiting">
              @for (width of waiting; track $index) {
                <li>
                  <span class="wl-skeleton dot"></span>
                  <span class="wl-skeleton bar" [style.--wait-width]="width"></span>
                </li>
              }
            </ol>
          </app-page-state>
        }
        @default {
          <div class="wl-card box">
            <ol class="wl-entries" aria-label="Changes" i18n-aria-label>
              @for (entry of entries(); track entry.id) {
                <!-- tabindex -1: focus can be put on the first entry of a page that arrived (Show earlier changes went with it). -->
                <li tabindex="-1">
                  @if (entry.actor; as actor) {
                    <app-face class="face" [person]="actor" [size]="22" decorative />
                  } @else {
                    <span class="face" aria-hidden="true"
                      ><app-person-label [person]="null" [size]="22" faceOnly
                    /></span>
                  }
                  <p class="sentence" i18n>
                    <b class="who">{{ entry.actor?.name ?? somebody }}</b> {{ sentence(entry) }}.
                  </p>
                  <time [attr.datetime]="entry.occurredAt">{{
                    entry.occurredAt | date: timeFormat(entry)
                  }}</time>
                </li>
              }
            </ol>
            @if (cursor()) {
              <app-entries-foot
                [busy]="loadingMore()"
                busyLabel="Loading earlier changes…"
                i18n-busyLabel
                (more)="more()"
                i18n
                >Show earlier changes</app-entries-foot
              >
            }
          </div>
        }
      }
    </section>
  `,
  styles: `
    :host {
      --changes-face: 22px;
      display: block;
    }
    h2 {
      margin: 0;
    }
    .lead {
      margin: var(--space-4) 0 var(--space-16);
      color: var(--text2);
    }
    .box {
      overflow: hidden;
    }
    .face {
      display: flex;
      align-self: start;
    }
    .sentence {
      margin: 0;
      min-inline-size: 0;
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .who {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    /* Loading (frame 04): a face and a sentence bar per row, in sight after the wait. */
    .waiting {
      overflow: hidden;
    }
    .dot {
      inline-size: var(--changes-face);
      block-size: var(--changes-face);
      border-radius: var(--radius-round);
    }
    .bar {
      inline-size: var(--wait-width);
      block-size: var(--space-12);
      margin-block-start: var(--space-4);
    }
  `,
})
export class ChangesSection {
  private readonly store = inject(SettingsStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly retry = new Retry();
  protected readonly somebody = $localize`Somebody`;
  /** The skeleton rows' sentence bars. */
  protected readonly waiting = ['62%', '44%', '56%', '38%'];
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly entries = signal<readonly ConfigChange[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly loadingMore = signal(false);
  private readonly projectName = computed(() => this.store.project()?.name ?? '');
  /** The configuration version alone: a re-read of the project that keeps it (a role lowered) leaves the pages already shown as they are. */
  private readonly configVersion = computed(() => this.store.project()?.configVersion);
  /** Counts first-page reads: a page of earlier changes asked before one belongs to a list no longer shown. */
  private run = 0;

  constructor() {
    // The first page, and again after every settings command that was answered: its answer moves the configuration version.
    effect(() => {
      if (this.configVersion() === undefined) return;
      untracked(() => void this.first());
    });
  }

  protected sentence(entry: ConfigChange): string {
    return changeSentence(entry, this.projectName(), this.locale);
  }

  /** `EEE d MMM, HH:mm`, as the activity; with the year for an entry outside the current year, in the viewer's zone. */
  protected timeFormat(entry: ConfigChange): string {
    return new Date(entry.occurredAt).getFullYear() === this.now().getFullYear()
      ? 'EEE d MMM, HH:mm'
      : 'EEE d MMM y, HH:mm';
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.first());
  }

  protected async more(): Promise<void> {
    const cursor = this.cursor();
    if (cursor === null || this.loadingMore()) return;
    const run = this.run;
    this.loadingMore.set(true);
    const page = await this.store.changes(cursor);
    this.loadingMore.set(false);
    if (run !== this.run) return;
    if (page === null) {
      this.toasts.show(MORE_FAILED);
      return;
    }
    const first = this.entries().length;
    this.entries.update((entries) => [...entries, ...page.items]);
    this.cursor.set(page.nextCursor);
    if (this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
    // The last page takes the button away: focus goes to the first entry that arrived.
    refocusAfterRender(
      this.injector,
      this.host,
      () => this.host.querySelectorAll<HTMLElement>('ol > li')[first] ?? null,
    );
  }

  private async first(): Promise<void> {
    const run = ++this.run;
    this.loadingMore.set(false);
    const page = await this.store.changes();
    if (run !== this.run) return;
    if (page) {
      this.entries.set(page.items);
      this.cursor.set(page.nextCursor);
      this.state.set('ready');
    } else if (this.state() !== 'ready') this.state.set('failed');
  }
}
