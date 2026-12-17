import { Component, computed, inject, input, output } from '@angular/core';
import {
  kindByName,
  lookOf,
  sizeWords,
  type AttachmentLook,
  type PortalMessage,
} from '@wilco/contracts';
import { FileGlyph, lookWord } from '../attachments/file-glyph';
import { ButtonDirective } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { PROSE_STYLES } from '../ui/atoms/prose-styles';
import { LastChangePipe } from '../ui/format/last-change';
import { picturesIn, portalFileIdOf, portalMarkdown } from './portal-markdown';
import { PersonDisc } from './portal-marks';

/** How the team's app draws a file of this name (its kind is the name's, the server checks it by the bytes): a picture, a PDF, a video, or any other file. */
export function portalLook(name: string): AttachmentLook {
  const kind = kindByName(name);
  return kind ? lookOf(kind) : 'file';
}

/** A file to open in the viewer, and what opened it (focus goes back there). */
export interface PortalOpen {
  readonly id: string;
  readonly opener: HTMLElement;
}

/** One line of the portal's file lists: a file sent (a link to it), one on its way (its bar) or one that failed (its reason, Try again where it may help). */
export interface PortalFileLine {
  readonly key: string;
  readonly name: string;
  readonly size: number;
  readonly href: string | null;
  /** 0 to 1 while it is sent; null otherwise. */
  readonly progress: number | null;
  readonly problem: string | null;
  readonly again: boolean;
  /** Can be taken off before it is sent (a file chosen in a form, or one that failed). */
  readonly removable: boolean;
}

/** Files as quiet lines on the lane (customer-service prototype): the glyph the team's app gives the kind, the name, the size; a file on its way shows its bar; Remove and Try again where they apply. A file sent opens the viewer by its name where the viewer shows it (a picture, a PDF, a video), else downloads. */
@Component({
  selector: 'app-portal-files',
  imports: [ButtonDirective, FileGlyph],
  template: `
    <ul [attr.aria-label]="label()">
      @for (file of files(); track file.key) {
        @let look = lookOf(file.name);
        <li [class.failed]="file.problem">
          <app-file-glyph [name]="look" />
          @if (file.href && look !== 'file') {
            <button type="button" class="name opens" (click)="opened(file.key, $event)">
              {{ file.name }}
            </button>
          } @else if (file.href) {
            <a [href]="file.href" download>{{ file.name }}</a>
          } @else {
            <span class="name">{{ file.name }}</span>
          }
          <span class="size">{{ size(file.size) }}</span>
          @if (file.problem) {
            <span class="problem" role="alert">{{ file.problem }}</span>
          }
          @if (file.progress !== null) {
            <span
              class="bar"
              role="progressbar"
              [attr.aria-label]="sending(file.name)"
              aria-valuemin="0"
              aria-valuemax="100"
              [attr.aria-valuenow]="percent(file.progress)"
              [style.--p]="file.progress"
            ></span>
          }
          <span class="acts">
            @if (file.again) {
              <button type="button" appButton="ghost" size="sm" (click)="retry.emit(file.key)" i18n>
                Try again
              </button>
            }
            @if (file.removable) {
              <button
                type="button"
                appButton="ghost"
                size="sm"
                [attr.aria-label]="removeLabel(file.name)"
                (click)="remove.emit(file.key)"
                i18n
              >
                Remove
              </button>
            }
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      --bar-h: 2px;
      --file-link-offset: 3px;
      display: block;
    }
    ul {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      position: relative;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-10);
      min-block-size: var(--control-lg);
      padding: var(--space-4) var(--space-6) var(--space-4) var(--space-12);
      box-sizing: border-box;
      overflow: hidden;
      border-radius: var(--radius-field);
      background: var(--lane);
      font-size: var(--fs-small);
    }
    app-file-glyph {
      flex: none;
      color: var(--text3);
    }
    a,
    .name {
      min-inline-size: 0;
      overflow-wrap: anywhere;
      color: var(--text);
      font-weight: var(--fw-medium);
    }
    .opens {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-weight: var(--fw-medium);
      text-align: start;
      cursor: zoom-in;
    }
    a,
    .opens {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--space-24);
      text-decoration: underline;
      text-decoration-color: var(--hairline2);
      text-underline-offset: var(--file-link-offset);
    }
    .size {
      color: var(--text3);
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      white-space: nowrap;
    }
    .problem {
      color: var(--danger-text);
    }
    .acts {
      display: inline-flex;
      gap: var(--space-4);
      margin-inline-start: auto;
    }
    .bar {
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      block-size: var(--bar-h);
      background: var(--select-dot);
      transform: scaleX(var(--p, 0));
      transform-origin: 0 50%;
      transition: transform var(--dur-fast) var(--curve-out);
    }
    @media (prefers-reduced-motion: reduce) {
      .bar {
        transition: none;
      }
    }
  `,
})
export class PortalFiles {
  readonly files = input.required<readonly PortalFileLine[]>();
  readonly label = input.required<string>();
  readonly retry = output<string>();
  readonly remove = output<string>();
  readonly open = output<PortalOpen>();
  protected readonly lookOf = portalLook;
  protected readonly size = (bytes: number) => sizeWords(bytes);
  protected opened(id: string, event: Event): void {
    this.open.emit({ id, opener: event.currentTarget as HTMLElement });
  }
  protected readonly percent = (part: number) => Math.round(part * 100);
  protected readonly sending = (name: string) => $localize`Sending ${name}:name:`;
  protected readonly removeLabel = (name: string) => $localize`Remove ${name}:name:`;
}

/** One message of a request's conversation (customer-service prototype, screen 4): the writer's mark (a team member's face, a customer's plain disc), their name, whom they write for (the organisation, or the company) and when; the text as written, with its line breaks (a team member's reply as the app's Markdown, links and pictures only); the files under it, a picture as its thumbnail as the team's strip draws it (attachments design, take B), any other file as a line; a picture its text shows is not repeated. A picture, PDF or video, under the text or in it, opens the viewer (`open`); any other file downloads. */
@Component({
  selector: 'app-message-entry',
  imports: [Face, LastChangePipe, PersonDisc, PortalFiles],
  host: { '(click)': 'inText($event)', '(keydown)': 'key($event)' },
  template: `
    @let message = this.message();
    @if (message.by.team) {
      <app-face
        [person]="{ id: message.by.name, name: message.by.name, image: message.by.image }"
        [size]="28"
        decorative
      />
    } @else {
      <app-person-disc [name]="message.by.name" [size]="28" />
    }
    <p class="head">
      <b>{{ message.by.you ? you : message.by.name }}</b>
      <span class="from"
        >{{ message.by.team ? organisation() : company() }} · {{ message.at | lastChange }}</span
      >
    </p>
    <div class="body">
      @if (message.by.team) {
        @if (prose()) {
          <div class="prose" [innerHTML]="html()"></div>
        }
      } @else {
        <p class="text">{{ message.text }}</p>
      }
      @if (pictures().length) {
        <ul class="tiles" [attr.aria-label]="picturesLabel">
          @for (file of pictures(); track file.id) {
            <li>
              <button
                type="button"
                class="tile"
                [attr.aria-label]="openLabel(file.name, file.size)"
                [title]="file.name"
                (click)="opened(file.id, $event)"
              >
                <img [src]="fileUrl()(file.id, 'thumb')" alt="" />
              </button>
            </li>
          }
        </ul>
      }
      @if (files().length) {
        <app-portal-files [files]="files()" [label]="filesLabel" (open)="open.emit($event)" />
      }
      <ng-content />
    </div>
  `,
  styles: `
    :host {
      --mark: 28px;
      --files-width: 360px;
      --tile-w: 128px;
      --tile-h: 96px;
      --hair: 1px;
      display: grid;
      grid-template-columns: var(--mark) minmax(0, 1fr);
      column-gap: var(--space-14);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      align-content: center;
      gap: var(--space-2) var(--space-8);
      min-block-size: var(--mark);
      margin: 0;
    }
    b {
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    .from {
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .body {
      grid-column: 2;
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: var(--measure-prose);
      min-inline-size: 0;
    }
    .text {
      margin: var(--space-4) 0 0;
      line-height: var(--lh-long);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .prose {
      margin-block-start: var(--space-4);
    }
    app-portal-files {
      max-inline-size: var(--files-width);
    }
    /* The team's tiles (file-strip.css): 4:3, cover, a hairline inside, zoom-in. */
    .tiles {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-10);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .tile {
      position: relative;
      display: block;
      inline-size: var(--tile-w);
      block-size: var(--tile-h);
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      overflow: hidden;
      background: var(--lane);
      cursor: zoom-in;
    }
    .tile::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      box-shadow: inset 0 0 0 var(--hair) var(--hairline);
      pointer-events: none;
    }
    .tile img {
      display: block;
      inline-size: 100%;
      block-size: 100%;
      object-fit: cover;
      transition: transform var(--dur-base) var(--curve-out);
    }
    .tile:hover img {
      transform: scale(1.03);
    }
  `,
})
export class MessageEntry {
  protected readonly prose = inject(PROSE_STYLES)();
  readonly message = input.required<PortalMessage>();
  readonly organisation = input.required<string>();
  readonly company = input.required<string>();
  /** A file's address, or its thumbnail's: `PortalClient.fileUrl`, with the preview in a preview. */
  readonly fileUrl = input.required<(id: string, part?: 'thumb') => string>();
  /** A picture, PDF or video asks to be shown in the viewer. */
  readonly open = output<PortalOpen>();
  protected readonly filesLabel = $localize`Files`;
  protected readonly picturesLabel = $localize`Pictures`;
  protected readonly you = $localize`You`;
  protected readonly html = computed(() => portalMarkdown(this.message().text, this.fileUrl()));
  /** The files under the text: a picture its text shows is left out. */
  private readonly under = computed(() => {
    const message = this.message();
    const inText = message.by.team ? picturesIn(message.text) : new Set<string>();
    return message.files.filter((file) => !inText.has(file.id.toLowerCase()));
  });
  protected readonly pictures = computed(() =>
    this.under().filter((file) => portalLook(file.name) === 'image'),
  );
  protected readonly files = computed<PortalFileLine[]>(() =>
    this.under()
      .filter((file) => portalLook(file.name) !== 'image')
      .map((file) => ({
        key: file.id,
        name: file.name,
        size: file.size,
        href: this.fileUrl()(file.id),
        progress: null,
        problem: null,
        again: false,
        removable: false,
      })),
  );

  protected openLabel(name: string, size: number): string {
    return $localize`Open ${name}:name:, ${lookWord('image')}:kind:, ${sizeWords(size)}:size:`;
  }

  protected opened(id: string, event: Event): void {
    this.open.emit({ id, opener: event.currentTarget as HTMLElement });
  }

  /** A picture of the request in a reply's text, or a link to one of its pictures, PDFs or videos: the viewer, never the raw file on a page of its own. */
  protected inText(event: Event): void {
    const target = event.target instanceof Element ? event.target.closest('img, a') : null;
    if (!target?.closest('.prose')) return;
    const id = portalFileIdOf(target.getAttribute(target.tagName === 'IMG' ? 'src' : 'href') ?? '');
    const file = this.message().files.find((each) => each.id.toLowerCase() === id);
    if (!file || portalLook(file.name) === 'file') return;
    event.preventDefault();
    this.open.emit({ id: file.id, opener: target as HTMLElement });
  }

  protected key(event: KeyboardEvent): void {
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof HTMLImageElement)
      this.inText(event);
  }
}
