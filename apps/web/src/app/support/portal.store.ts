import {
  DOCUMENT,
  Injectable,
  LOCALE_ID,
  PendingTasks,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  portalMeSchema,
  portalProjectListSchema,
  portalRequestListSchema,
  type PortalMe,
  type PortalProject,
  type PortalRequestRow,
} from '@wilco/contracts';
import { trackPending } from '../api/pending';
import { keepOnlyDraftsOf } from '../session/drafts-sweep';
import { PortalClient } from './portal.client';
import { clearPreview, readPreview } from './preview';

export type PortalState = 'loading' | 'ready' | 'error';

/** A file on its way to a request (Customer Service web plan, Task 4): sent one at a time after the request or the message it belongs to, with its progress (0 to 1); one that failed waits with its reason, and `again` when trying again may help. */
export interface PortalUpload {
  readonly key: number;
  readonly number: number;
  readonly message: string | null;
  readonly file: File;
  readonly progress: number;
  readonly state: 'waiting' | 'sending' | 'failed';
  readonly reason: string | null;
  readonly again: boolean;
}

/** What every page of the portal reads (Customer Service plan, Task 1): who is signed in (or whom a preview shows), the products the company may ask about, and its requests, newest activity first. Provided by the portal's shell. Never optimistic: each write's page asks again afterwards. Every request is a pending task, so `whenStable()` waits for it. */
@Injectable()
export class PortalStore {
  private readonly client = inject(PortalClient);
  private readonly tasks = inject(PendingTasks);
  private readonly document = inject(DOCUMENT);
  private readonly answer = signal<PortalMe | null>(null);
  readonly me = this.answer.asReadonly();
  readonly projects = signal<readonly PortalProject[]>([]);
  readonly requests = signal<readonly PortalRequestRow[]>([]);
  /** The next page of requests, while there is one. */
  private readonly next = signal<string | null>(null);
  readonly hasMore = computed(() => this.next() !== null);
  readonly state = signal<PortalState>('loading');
  /** A team member's preview: nothing can be sent. Unknown until the portal has answered, so no write is drawn before. */
  readonly preview = computed(() => this.answer()?.preview ?? null);
  readonly mayWrite = computed(() => this.answer() !== null && this.preview() === null);
  /** The largest file the install takes, in bytes; null until the portal has answered. */
  readonly maxBytes = computed(() => this.answer()?.maxBytes ?? null);
  /** Whether the install sends mail: without it no page promises an email (CS D2 review, I1). */
  readonly mail = computed(() => this.answer()?.mail ?? false);
  /** Nobody else of the company can sign in: "Your requests", "Only you and <Org> see it". */
  readonly alone = computed(() => this.answer()?.company.alone ?? false);
  private readonly locale = inject(LOCALE_ID);
  /** Who of the company sees its requests, the person first ("you, Marek D. and Ola S."), "others" for those beyond three: names, never a count. */
  readonly people = computed(() => {
    const company = this.answer()?.company;
    if (!company) return '';
    const names = [$localize`you`, ...company.others, ...(company.more ? [$localize`others`] : [])];
    return new Intl.ListFormat(this.locale, { type: 'conjunction' }).format(names);
  });
  private seq = 0;
  /** The files on their way or failed, in the order given. */
  readonly uploads = signal<readonly PortalUpload[]>([]);
  /** Counts the files sent: a request's page reads itself again when it moves. */
  readonly filesSent = signal(0);
  private uploadKey = 0;
  private pumping = false;

  /** Reads the preview from the address the tab opened (or the one kept for it), then the portal. A session that is a customer's own is no preview, whatever the address said. */
  load(): Promise<void> {
    this.client.preview.set(readPreview(this.document.location.href));
    return this.refresh();
  }

  refresh(): Promise<void> {
    const n = ++this.seq;
    return trackPending(this.tasks, async () => {
      const [me, projects, requests] = await Promise.all([
        this.client.get('/me', portalMeSchema),
        this.client.get('/projects', portalProjectListSchema),
        this.client.get('/requests', portalRequestListSchema),
      ]);
      if (n !== this.seq) return;
      if (!me.ok || !projects.ok || !requests.ok) {
        if (this.answer() === null) this.state.set('error');
        return;
      }
      if (me.data.preview === null && this.client.preview() !== null) {
        clearPreview();
        this.client.preview.set(null);
      }
      this.answer.set(me.data);
      // Somebody else signed in on this tab: no draft another person typed is theirs to see (as the team's session does).
      if (me.data.preview === null && me.data.person) keepOnlyDraftsOf(me.data.person.id);
      this.projects.set(projects.data);
      this.requests.set(requests.data.items);
      this.next.set(requests.data.nextCursor);
      this.state.set('ready');
    });
  }

  /** The next page of requests. */
  more(): Promise<void> {
    const cursor = this.next();
    if (cursor === null) return Promise.resolve();
    const n = this.seq;
    return trackPending(this.tasks, async () => {
      const page = await this.client.get(
        `/requests?cursor=${encodeURIComponent(cursor)}`,
        portalRequestListSchema,
      );
      if (n !== this.seq || !page.ok) return;
      this.requests.update((rows) => [...rows, ...page.data.items]);
      this.next.set(page.data.nextCursor);
    });
  }

  /** Queues files for request `number` (its first message, or the message named), sent one at a time. */
  upload(number: number, files: readonly File[], message: string | null = null): void {
    if (!files.length) return;
    this.uploads.update((list) => [
      ...list,
      ...files.map((file) => ({
        key: ++this.uploadKey,
        number,
        message,
        file,
        progress: 0,
        state: 'waiting' as const,
        reason: null,
        again: false,
      })),
    ]);
    void this.pump();
  }

  retry(key: number): void {
    this.change(key, { state: 'waiting', progress: 0, reason: null, again: false });
    void this.pump();
  }

  dropUpload(key: number): void {
    this.uploads.update((list) => list.filter((each) => each.key !== key));
  }

  private change(key: number, change: Partial<PortalUpload>): void {
    this.uploads.update((list) =>
      list.map((each) => (each.key === key ? { ...each, ...change } : each)),
    );
  }

  private pump(): Promise<void> {
    if (this.pumping) return Promise.resolve();
    this.pumping = true;
    return trackPending(this.tasks, async () => {
      try {
        for (;;) {
          const next = this.uploads().find((each) => each.state === 'waiting');
          if (!next) return;
          this.change(next.key, { state: 'sending' });
          const answer = await this.client.upload(
            next.number,
            next.file,
            (progress) => this.change(next.key, { progress }),
            next.message ?? undefined,
          );
          if (answer.ok) {
            this.dropUpload(next.key);
            this.filesSent.update((n) => n + 1);
            continue;
          }
          // A kind refused by its bytes (a name the form let through) is refused again on every try: the form's words, no Try again.
          const [reason, again] =
            answer.status === 413
              ? [$localize`Too large to send.`, false]
              : answer.status === 415
                ? [$localize`This kind is not allowed.`, false]
                : answer.error.code === 'request_solved'
                  ? [$localize`Not sent: the request is finished.`, false]
                  : [$localize`Could not be sent.`, true];
          this.change(next.key, { state: 'failed', reason, again });
        }
      } finally {
        this.pumping = false;
      }
    });
  }

  /** "Back to wilco": the tab leaves the preview. */
  leavePreview(): void {
    clearPreview();
    this.client.preview.set(null);
  }
}
