import { Clipboard } from '@angular/cdk/clipboard';
import { DOCUMENT, Location } from '@angular/common';
import {
  InjectionToken,
  Injectable,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import {
  attachmentDownloadPath,
  attachmentListSchema,
  attachmentRemovedSchema,
  attachmentPath,
  attachmentSchema,
  kindByName,
  lookOf,
  sizeWords,
  type Attachment,
  type AttachmentLook,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { newId } from '../api/new-id';
import { ToastService, type ToastPart } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import type { ViewerFiles } from './file-viewer';

import type { FileTarget } from './file-target';

export type { FileTarget } from './file-target';
export type RefusalReason = 'too_large' | 'kind_not_allowed';

/** A file on its way: drawn at once in its final place, its bar by `progress` (0 to 1). `preview`: the local file's `blob:` address for an image or a video, for the tile and the editor's NodeView only, never stored. `done` answers the stored file, or null when it was stopped or refused. `kept`: put in a text before its issue existed and not sent yet (`keepUnsent`). `said`: once it was refused or failed, the words its toast or foot line said after its name (empty for "Not added:"); null otherwise. */
export interface Upload {
  readonly id: string;
  readonly name: string;
  readonly look: AttachmentLook;
  readonly size: number;
  readonly target: FileTarget;
  readonly preview: string | null;
  readonly progress: WritableSignal<number>;
  readonly kept: WritableSignal<boolean>;
  readonly said: WritableSignal<string | null>;
  readonly done: Promise<Attachment | null>;
}

/** Makes the request an upload is sent with: a spec gives a fake (`testing.ts`), as `fakeServer` fakes `fetch`. */
export const MAKE_XHR = new InjectionToken<() => XMLHttpRequest>('the upload request', {
  providedIn: 'root',
  factory: () => () => new XMLHttpRequest(),
});

const MB = 1024 * 1024;
const BACK = (name: string) => $localize`${name}:name: is back`;
const UPLOADING = (names: string) => $localize`Uploading ${names}:names:`;
export const UPLOADING_FOOT = $localize`Uploading…`;
export const tooLarge = (max: number) => $localize`Too large: ${sizeWords(max)}:limit: at most.`;
export const NOT_ALLOWED = $localize`This kind is not allowed.`;
export const atMost = (max: number) => $localize`${sizeWords(max)}:limit: at most`;

/** The files a paste carries, or none when it carries text as well: an office app puts a picture of the copied cells or paragraphs beside their text, and that paste is the text. A browser's Copy image (a lone `<img>` as HTML) and a file copied in a file manager (its name as plain text) are files. */
export function pastedFiles(event: ClipboardEvent): File[] {
  const data = event.clipboardData;
  const words = (data?.getData('text/html') ?? '')
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>|&nbsp;|\s/g, '');
  return words ? [] : [...(data?.files ?? [])];
}

/** The files of one issue (attachments design; plan delivery B task 1): the list as the server reads it (newest first, the caller's own held files among them), the uploads on their way, the checks before sending, Delete with Undo. Provided by the issue's holder (`issue-work.ts`), so a page and a preview each keep their own. A failed read draws nothing and says nothing: the issue reads as it did without files. */
@Injectable()
export class AttachmentsStore implements ViewerFiles {
  private readonly api = inject(ApiClient);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly makeXhr = inject(MAKE_XHR);
  private readonly clipboard = inject(Clipboard);
  private readonly location = inject(Location);
  private key: string | null = null;
  private run = 0;
  /** The newest read drawn: an older answer that lands after it is dropped, and one that lands while (or after) a newer read fails is kept. */
  private applied = 0;
  /** How often a write here changed the list (an upload stored, a Delete, an Undo, a poster): a read that left before one is read again. */
  private writes = 0;
  /** This issue's list has been drawn once: what a later read changes glides. */
  private read = false;
  /** The files being deleted here, out of the list before the server answers: a read meanwhile does not bring them back. */
  private readonly leaving = new Set<string>();
  private readonly requests = new Map<string, XMLHttpRequest>();
  /** The files kept unsent, by id: each sends itself to the key it is given, or ends unsent with null. */
  private readonly unsent = new Map<string, (key: string | null) => void>();
  /** Set where the issue does not exist yet (the New issue dialog): a file put in the text or in its rows is kept here, a picture drawn from the local file, and sent by `sendKept` once the issue is created. */
  keepUnsent = false;
  readonly items = signal<readonly Attachment[]>([]);
  readonly maxBytes = signal(25 * MB);
  readonly uploads = signal<readonly Upload[]>([]);
  /** The files a draft carries as rows under its text (any file but a picture, which goes in the text): a comment being written, or the New issue dialog's description. Their ids, in the order added. */
  readonly composerIds = signal<readonly string[]>([]);
  /** A refusal said in an open editor's foot instead of a toast (the design's "In an open editor the line goes in the editor's foot instead"). */
  readonly footLine = signal<{ target: FileTarget; text: string } | null>(null);
  /** Who wrote each comment that carries a file (the issue's holder keeps it from Activity): " · in Tom R.'s comment". */
  readonly commenters = signal<ReadonlyMap<string, string>>(new Map());
  /** Runs a change of the list on screen: the strip sets it so neighbours glide (`glide.ts`); at once otherwise. */
  motion: (change: () => void) => void = (change) => change();
  /** The viewer's file and what opened it, while it is open. */
  readonly viewing = signal<{ id: string; opener: HTMLElement | null } | null>(null);
  /** The viewer's addresses: the team's API. */
  readonly path = attachmentPath;
  readonly download = attachmentDownloadPath;

  /** Every file a text may draw: the live list (held files included, so a draft draws its own pictures) and the uploads on their way. */
  readonly live: Signal<ReadonlySet<string>> = computed(
    () =>
      new Set([...this.items().map((each) => each.id), ...this.uploads().map((each) => each.id)]),
  );
  /** The pictures' sizes the server gave: a picture in a text reserves its box before it loads. */
  readonly sizes = computed(
    () =>
      new Map(
        this.items().flatMap((each) =>
          each.width && each.height ? [[each.id, [each.width, each.height] as const] as const] : [],
        ),
      ),
  );
  /** The files everyone reading the issue sees: not held, and not one still drawn as an upload (a read may hear of it before its own request ends). */
  readonly shown = computed(() => {
    const sending = new Set(this.uploads().map((each) => each.id));
    return this.items().filter((each) => !each.held && !sending.has(each.id));
  });
  /** The strip's tiles (pictures, PDFs, videos) and rows (any other file), newest first; the description's own files left out, so nothing shows twice. Uploads to the issue stand first. The strip shows the customer's files (`fromCustomer`) in a group of their own. */
  readonly tiles = computed(() =>
    this.shown().filter((each) => !each.inDescription && each.look !== 'file'),
  );
  readonly rows = computed(() =>
    this.shown().filter((each) => !each.inDescription && each.look === 'file'),
  );
  readonly issueUploads = computed(() => this.uploads().filter((each) => each.target === 'issue'));
  /** Whether a comment carries a file. */
  carries(commentId: string): boolean {
    return this.shown().some((each) => each.commentId === commentId);
  }
  /** The viewer's walk: the issue's pictures, PDFs and videos in the strip's order, the description's included, the customer's group after the team's. */
  readonly walk = computed(() =>
    this.shown()
      .filter((each) => each.look !== 'file')
      .sort((a, b) => Number(!!a.fromCustomer) - Number(!!b.fromCustomer)),
  );

  /** Reads the issue's files, again on a live read, where a file that came or went glides; another issue's answer, or one older than what is drawn, is dropped, and one that left before a write here ended is asked for again, so it never undoes that write. */
  async load(key: string): Promise<void> {
    if (key !== this.key) {
      this.items.set([]);
      this.composerIds.set([]);
      this.read = false;
    }
    this.key = key;
    const run = ++this.run;
    const { writes } = this;
    const answer = await this.api.get(
      `/issues/${encodeURIComponent(key)}/attachments`,
      attachmentListSchema,
    );
    if (key !== this.key || run < this.applied || !answer.ok) return;
    if (writes !== this.writes) return this.load(key);
    const items = answer.data.items.filter((each) => !this.leaving.has(each.id));
    const ids = (files: readonly Attachment[]) => files.map((each) => each.id).join();
    // Only a file that came or went glides: the same files read again are set as they are.
    if (this.read && ids(items) !== ids(this.items())) this.motion(() => this.items.set(items));
    else this.items.set(items);
    this.read = true;
    this.applied = run;
    this.maxBytes.set(answer.data.maxBytes);
  }

  byId(id: string): Attachment | Upload | undefined {
    return (
      this.items().find((each) => each.id === id) ?? this.uploads().find((each) => each.id === id)
    );
  }

  /** The checks before anything is sent: the kind by the name (`kindByName`) and the size against `maxBytes`, once an issue's list has said it (with no issue, the New issue dialog, the server's answer says it). The server checks both again by the bytes. */
  check(files: readonly File[]): {
    ok: File[];
    refused: { reason: RefusalReason; names: string[] }[];
  } {
    const ok: File[] = [];
    const by: Record<RefusalReason, string[]> = { kind_not_allowed: [], too_large: [] };
    for (const file of files) {
      if (!kindByName(file.name)) by.kind_not_allowed.push(file.name);
      else if (this.key && file.size > this.maxBytes()) by.too_large.push(file.name);
      else ok.push(file);
    }
    const refused = (['kind_not_allowed', 'too_large'] as const)
      .filter((reason) => by[reason].length)
      .map((reason) => ({ reason, names: by[reason] }));
    return { ok, refused };
  }

  /** Says the refusals: in the open editor's foot for an editor's files, else one toast, each reason after its names in bold ("**a.exe**, **b.exe** This kind is not allowed."). `said`: the server's own words for a file sent after its text was gone, whose limit was never read here. */
  refuse(
    refused: readonly { reason: RefusalReason; names: readonly string[] }[],
    target: FileTarget,
    said?: string,
  ): void {
    if (!refused.length) return;
    const words = (reason: RefusalReason) => this.words(reason, said);
    if (target !== 'issue') {
      this.footLine.set({
        target,
        text: refused.map((each) => `${each.names.join(', ')}: ${words(each.reason)}`).join(' '),
      });
      return;
    }
    const parts: ToastPart[] = refused.flatMap((each, at) => [
      ...(at ? [{ text: ' ' }] : []),
      ...each.names.flatMap((name, i) => [
        ...(i ? [{ text: ', ' }] : []),
        { text: name, bold: true },
      ]),
      { text: ` ${words(each.reason)}` },
    ]);
    this.toasts.show(
      parts.map((part) => part.text).join(''),
      'failure',
      undefined,
      undefined,
      undefined,
      parts,
    );
  }

  /** A refusal's words after the file's name: `said`, the server's own, else this page's. */
  private words(reason: RefusalReason, said?: string): string {
    return said ?? (reason === 'too_large' ? tooLarge(this.maxBytes()) : NOT_ALLOWED);
  }

  /** Checks and sends each file; answers the uploads started (the refused are said). An editor's files go `held`. */
  attach(files: readonly File[], target: FileTarget): Upload[] {
    const key = this.key;
    if ((!key && !this.keepUnsent) || !files.length) return [];
    if (target !== 'issue') this.footLine.set(null);
    const { ok, refused } = this.check(files);
    this.refuse(refused, target);
    const started = ok.map((file) => this.send(key, file, target));
    if (started.length && key)
      announcePolitely(this.injector, UPLOADING(started.map((each) => each.name).join(', ')));
    return started;
  }

  /** Sends the kept files whose ids are in `ids` to the issue just created and answers them; the others end unsent. A refusal is said by a toast, as the text that took them is gone by then. */
  sendKept(key: string, ids: readonly string[]): Upload[] {
    const kept = this.uploads().filter((each) => this.unsent.has(each.id));
    const sent = kept.filter((each) => ids.includes(each.id));
    for (const each of kept) this.unsent.get(each.id)?.(sent.includes(each) ? key : null);
    if (sent.length)
      announcePolitely(this.injector, UPLOADING(sent.map((each) => each.name).join(', ')));
    return sent;
  }

  /** Ends every kept file unsent: the dialog closed with no create on its way. */
  dropKept(): void {
    for (const end of [...this.unsent.values()]) end(null);
  }

  /** "×" on an upload: the request is stopped and the file leaves; the toast says so for a file of the issue. */
  stop(id: string): void {
    const upload = this.uploads().find((each) => each.id === id);
    this.unsent.get(id)?.(null);
    this.requests.get(id)?.abort();
    if (upload?.target === 'issue')
      this.toasts.show(`${STOPPED} ${upload.name}`, 'done', undefined, undefined, undefined, [
        { text: `${STOPPED} ` },
        { text: upload.name, bold: true },
      ]);
  }

  /** Waits for every upload into `target`, as Save and Comment do before they send. */
  async settled(target: FileTarget): Promise<void> {
    await Promise.all(
      this.uploads()
        .filter((each) => each.target === target)
        .map((each) => each.done),
    );
  }

  /** Delete (`mayDelete`): the file leaves the strip, the rows and every text at once; the toast offers Undo. A refusal puts it back and says why. */
  async remove(id: string): Promise<boolean> {
    const file = this.items().find((each) => each.id === id);
    if (!file) return false;
    this.leaving.add(id);
    this.motion(() => this.items.update((items) => items.filter((each) => each.id !== id)));
    const answer = await this.api.delete(
      `/attachments/${encodeURIComponent(id)}`,
      attachmentRemovedSchema,
    );
    this.leaving.delete(id);
    this.writes++;
    if (!answer.ok) {
      this.put(file);
      this.toasts.show(answer.error.message);
      return false;
    }
    const removal = answer.data.removal;
    this.toasts.show(
      `${DELETED} ${file.name}`,
      'done',
      undefined,
      { label: UNDO, run: () => void this.restore(file, removal) },
      undefined,
      [{ text: `${DELETED} ` }, { text: file.name, bold: true }],
    );
    return true;
  }

  /** Undo: the file comes back in its place, in the strip and in every text that links it. */
  async restore(file: Attachment, removal: string): Promise<void> {
    this.toasts.dismiss();
    const answer = await this.api.post(
      `/attachments/${encodeURIComponent(file.id)}/restore`,
      { removal },
      attachmentSchema,
    );
    if (!answer.ok) {
      this.toasts.show(answer.error.message);
      return;
    }
    this.put(answer.data);
    announcePolitely(this.injector, BACK(file.name));
  }

  /** Copy link: the issue's address with `?file=<id>`, which opens the viewer on that file. */
  copyLink(file: Pick<Attachment, 'id' | 'name'>): void {
    const path = `/issues/${encodeURIComponent(this.key ?? '')}?file=${file.id}`;
    const ok = this.clipboard.copy(
      `${window.location.origin}${this.location.prepareExternalUrl(path)}`,
    );
    if (!ok) this.toasts.show(NOT_COPIED);
    else
      this.toasts.show(`${COPIED} ${file.name}`, 'done', undefined, undefined, undefined, [
        { text: `${COPIED} ` },
        { text: file.name, bold: true },
      ]);
  }

  /** Files sent to the issue's strip from elsewhere (a paste on the page, the open description editor): once drawn, those whose row or tile is out of sight are said, "Added **handover.pdf**", so nobody sends one twice for want of a sign. */
  sayUnseen(uploads: readonly Upload[]): void {
    if (!uploads.length) return;
    const doc = this.injector.get(DOCUMENT);
    afterNextRender(
      () => {
        const unseen = uploads.filter((upload) => {
          const at = doc
            .querySelector(`app-file-strip [data-file="${upload.id}"]`)
            ?.getBoundingClientRect();
          return !at || at.bottom <= 0 || at.top >= innerHeight;
        });
        if (unseen.length) this.added(unseen.map((each) => each.name));
      },
      { injector: this.injector },
    );
  }

  private added(names: readonly string[]): void {
    this.toasts.show(`${ADDED} ${names.join(', ')}`, 'done', undefined, undefined, undefined, [
      { text: `${ADDED} ` },
      ...names.flatMap((name, i) => [...(i ? [{ text: ', ' }] : []), { text: name, bold: true }]),
    ]);
  }

  /** A poster came for a PDF or a video: its tile draws the thumbnail. */
  postered(id: string): void {
    this.writes++;
    this.items.update((items) =>
      items.map((each) => (each.id === id ? { ...each, thumb: true } : each)),
    );
  }

  /** In its place by time, newest first. */
  private put(file: Attachment): void {
    this.writes++;
    this.motion(() =>
      this.items.update((items) =>
        [...items.filter((each) => each.id !== file.id), file].sort((a, b) =>
          b.addedAt.localeCompare(a.addedAt),
        ),
      ),
    );
  }

  /** Sends a file to the issue `key`, or with no key keeps it unsent till `sendKept` (`keepUnsent`). A description's file that is not a picture stands outside its text (attachments design, "Files outside the text"): on the issue it goes to the issue's files as Attach a file sends it; in the New issue dialog it is a row under the text, sent the same way, never held. */
  private send(key: string | null, file: File, put: FileTarget): Upload {
    const id = newId();
    const kind = kindByName(file.name);
    const look = kind ? lookOf(kind) : 'file';
    const outside = put === 'description' && look !== 'image';
    const target: FileTarget = outside && key ? 'issue' : put;
    const preview =
      look === 'image' || look === 'video' ? (URL.createObjectURL?.(file) ?? null) : null;
    const progress = signal(0);
    const kept = signal(!key);
    const said = signal<string | null>(null);
    // Sent after the text that took it is gone (the New issue dialog closed): a refusal is a toast.
    let sayTo = target;
    const xhr = this.makeXhr();
    this.requests.set(id, xhr);
    let end!: (stored: Attachment | null) => void;
    const done = new Promise<Attachment | null>((resolve) => {
      end = (stored: Attachment | null) => {
        this.requests.delete(id);
        this.unsent.delete(id);
        if (stored) this.put(stored);
        this.uploads.update((uploads) => uploads.filter((each) => each.id !== id));
        if (!stored) this.composerIds.update((ids) => ids.filter((each) => each !== id));
        // The tile and the NodeView keep the local picture till the stored one has loaded.
        if (preview) setTimeout(() => URL.revokeObjectURL?.(preview), 60_000);
        resolve(stored);
      };
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total) progress.set(event.loaded / event.total);
      };
      xhr.onload = () => {
        if (xhr.status === 200 || xhr.status === 201) {
          let body: unknown = null;
          try {
            body = JSON.parse(xhr.responseText);
          } catch {
            // Not JSON: a proxy's page.
          }
          const parsed = attachmentSchema.safeParse(body);
          progress.set(1);
          end(parsed.success ? parsed.data : null);
          if (parsed.success && (look === 'pdf' || look === 'video'))
            void import('./poster').then((poster) =>
              poster.postPoster(file, parsed.data.id, look).then((ok) => ok && this.postered(id)),
            );
          return;
        }
        const reason =
          xhr.status === 413 ? 'too_large' : xhr.status === 415 ? 'kind_not_allowed' : null;
        if (reason) {
          const words = this.words(
            reason,
            reason === 'too_large' && sayTo !== target ? serverWords(xhr.responseText) : undefined,
          );
          this.refuse([{ reason, names: [file.name] }], sayTo, words);
          said.set(words);
        } else failed();
        end(null);
      };
      const failed = () => {
        this.toasts.show(`${NOT_ADDED} ${file.name}`);
        said.set('');
      };
      xhr.onerror = () => {
        failed();
        end(null);
      };
      xhr.onabort = () => end(null);
    });
    const upload: Upload = {
      id,
      name: file.name,
      look,
      size: file.size,
      target,
      preview,
      progress,
      kept,
      said,
      done,
    };
    this.motion(() => this.uploads.update((uploads) => [upload, ...uploads]));
    if (look !== 'image' && (target === 'comment' || (outside && !key)))
      this.composerIds.update((ids) => [...ids, id]);
    const go = (to: string) => {
      const query = new URLSearchParams({
        id,
        name: file.name,
        ...(target === 'issue' || outside ? {} : { held: 'true' }),
      });
      xhr.open('POST', `/api/v1/issues/${encodeURIComponent(to)}/attachments?${query}`);
      // Set here, never the file's own type: a .json would go to the server's JSON parser (attachments design, "Routes").
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.send(file);
    };
    if (key) go(key);
    else
      this.unsent.set(id, (to) => {
        this.unsent.delete(id);
        if (!to) return end(null);
        sayTo = 'issue';
        kept.set(false);
        go(to);
      });
    return upload;
  }
}

/** The message of an API error's body, or undefined for anything else (a proxy's page). */
function serverWords(body: string): string | undefined {
  try {
    const message = (JSON.parse(body) as { message?: unknown }).message;
    return typeof message === 'string' ? message : undefined;
  } catch {
    return undefined;
  }
}

const DELETED = $localize`Deleted`;
const ADDED = $localize`Added`;
const COPIED = $localize`Copied the link to`;
const NOT_COPIED = $localize`The link could not be copied.`;
const STOPPED = $localize`Stopped`;
const UNDO = $localize`Undo`;
const NOT_ADDED = $localize`Not added:`;
