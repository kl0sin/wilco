import {
  Component,
  PendingTasks,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { portalRequestSchema, sizeWords, type PortalProject } from '@wilco/contracts';
import { trackPending } from '../api/pending';
import { dropDraft, keepDraft, readDraft } from '../session/drafts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { FormField } from '../ui/molecules/form-field';
import { ProjectTile } from '../ui/atoms/project-tile';
import { DescriptionField } from '../issues/description-field';
import { PageHeader } from '../ui/molecules/page-header';
import { RadioTile, RadioTiles } from '../ui/molecules/radio-tiles';
import { PortalFiles } from './message-entry';
import { PortalGlyph } from './portal-glyph';
import { initials } from './portal-marks';
import { PortalClient } from './portal.client';
import { PortalStore } from './portal.store';
import { ProductFacts } from './product-card';
import { ChosenFiles } from './reply-box';

/** Where a new request's draft is kept, for the person (`session/drafts.ts`). */
const DRAFT = 'portal-new-request';

/** New request (Customer Service design, "The portal"; customer-service prototype screen 3): the product (a choice where the company has several; `?product=` picks one), the kind (a choice where the product offers several), the title, the description in the team's description editor (Markdown, no mentions; a picture goes in through Attach files, not by pasting: the portal has no request to hold it before Send), and files, sent one by one once the request exists; the title and description become the issue's own. `?follows=14` names the earlier request it follows ("Need more help with this?"). A refused field says why beside it. Never in a team member's preview: that opens the portal's start instead. */
@Component({
  selector: 'app-portal-new-request-page',
  imports: [
    ButtonDirective,
    DescriptionField,
    FormField,
    Icon,
    InputDirective,
    LinkDirective,
    PageHeader,
    PortalFiles,
    PortalGlyph,
    ProductFacts,
    ProjectTile,
    RadioTile,
    RadioTiles,
    RouterLink,
  ],
  template: `
    @let me = store.me()!;
    @let products = store.projects();
    <app-page-header heading="New request" i18n-heading>
      <a crumb appLink tone="crumb" routerLink="/support"
        ><app-icon name="chevron-left" [size]="12" />{{ back() }}</a
      >
      <span lead>
        @if (store.alone()) {
          <ng-container i18n>{{ me.organisation.name }} answers here.</ng-container>
        } @else {
          <ng-container i18n
            >Everyone at {{ me.company.name }} will see it. {{ me.organisation.name }} answers
            here.</ng-container
          >
        }
      </span>
    </app-page-header>
    <div class="two">
      <form class="wl-card form" novalidate (submit)="send($event)">
        @if (follows(); as follows) {
          <p class="follows">
            <app-icon name="link" [size]="14" />
            @if (followsTitle(); as title) {
              <span i18n>Follows your earlier request {{ follows }}, “{{ title }}”.</span>
            } @else {
              <span i18n>Follows your earlier request {{ follows }}.</span>
            }
          </p>
        }
        @if (products.length > 1) {
          <app-radio-tiles
            #productField
            legend="Which product is it about?"
            i18n-legend
            [(value)]="product"
            [error]="productError()"
            (valueChange)="productError.set(null); kindError.set(null)"
          >
            @for (each of products; track each.id) {
              <app-radio-tile [value]="each.id" [heading]="each.name">
                <app-project-tile lead [project]="tile(each)" [size]="24" />
              </app-radio-tile>
            }
          </app-radio-tiles>
        } @else if (chosen(); as only) {
          <p class="fixed">
            <app-project-tile [project]="tile(only)" [size]="24" /><span i18n
              >About <b>{{ only.name }}</b></span
            >
          </p>
        }
        @if (kinds().length > 1) {
          <app-radio-tiles
            #kindField
            legend="What kind of request is it?"
            i18n-legend
            [(value)]="kind"
            [error]="kindError()"
            (valueChange)="kindError.set(null)"
          >
            @for (each of kinds(); track each.id) {
              <app-radio-tile [value]="each.id" [heading]="each.label">{{
                each.description
              }}</app-radio-tile>
            }
          </app-radio-tiles>
        }
        <!-- The three refusals of an empty form drawn alike, each with the warning sign (customer review M6). -->
        <app-form-field #titleField label="Title" i18n-label errorSign [error]="titleError()">
          <input
            #title
            appInput
            name="title"
            autocomplete="off"
            placeholder="In a few words"
            i18n-placeholder
            [value]="kept?.title ?? ''"
            (input)="titleError.set(null); keepTyped()"
          />
        </app-form-field>
        <div class="describe">
          <p class="wl-label" i18n>Describe it</p>
          <p class="wl-hint" i18n>The more you tell us, the faster we can help.</p>
          <app-description-field
            #textField
            look="dialog"
            label="Describe it"
            i18n-label
            placeholder="What happened, and what did you expect?"
            i18n-placeholder
            [mentions]="false"
            [slim]="true"
            [locked]="busy()"
            [value]="message()"
            (valueChange)="message.set($event); textError.set(null); keepTyped()"
            (commit)="send()"
          />
          @if (textError(); as error) {
            <p class="wl-error" role="alert"><app-icon name="warning" [size]="12" />{{ error }}</p>
          }
        </div>
        <div class="files">
          <p class="wl-label" i18n>Files <span class="optional">(optional)</span></p>
          @if (files.lines().length) {
            <app-portal-files
              [files]="files.lines()"
              [label]="filesLabel"
              (remove)="files.remove($event)"
            />
          }
          <div class="attach">
            <input
              #picker
              class="tw:sr-only"
              type="file"
              multiple
              tabindex="-1"
              aria-hidden="true"
              (change)="files.add(picker.files); picker.value = ''"
            />
            <button type="button" appButton="line" size="md" (click)="picker.click()">
              <app-portal-glyph name="clip" /><span i18n>Attach files</span>
            </button>
            @if (store.maxBytes(); as max) {
              <span class="quiet">{{ filesHint(max) }}</span>
            }
          </div>
        </div>
        @if (refusal(); as refusal) {
          <p class="wl-error" role="alert">{{ refusal }}</p>
        }
        <div class="send">
          <button
            type="submit"
            appButton="ink"
            size="xl"
            [busy]="busy()"
            busyLabel="Sending…"
            i18n-busyLabel
            i18n
          >
            Send request
          </button>
          <!-- No email promised on an install that sends none (CS D2 review, I1). -->
          @if (store.mail()) {
            <p i18n>We email you when the team answers.</p>
          } @else {
            <p i18n>The team answers here.</p>
          }
        </div>
      </form>
      <aside class="wl-card side" aria-labelledby="portal-next">
        <h2 id="portal-next" i18n>What happens next</h2>
        <ol class="steps">
          <li>
            @if (chosen(); as product) {
              <ng-container i18n>The team gets your request about {{ product.name }}.</ng-container>
            } @else {
              <ng-container i18n>The team gets your request.</ng-container>
            }
          </li>
          @if (store.mail()) {
            <li i18n>Someone answers here, in support hours. You get an email.</li>
          } @else {
            <li i18n>Someone answers here, in support hours.</li>
          }
          <li>
            @if (store.alone()) {
              <ng-container i18n>Answer on the request’s page.</ng-container>
            } @else {
              <ng-container i18n
                >Answer on the request’s page. Everyone at {{ me.company.name }} can follow
                it.</ng-container
              >
            }
          </li>
        </ol>
        @if (chosen(); as product) {
          <h2>{{ product.name }}</h2>
          <app-product-facts [product]="product" />
        }
      </aside>
    </div>
  `,
  styles: `
    :host {
      --step: 22px;
      --choice-min: 200px;
      display: block;
    }
    /* The choices as the approved screen draws them: as many across as fit (three products, three kinds), the product's tile beside its name. */
    app-radio-tiles {
      --radio-tiles-columns: repeat(auto-fit, minmax(var(--choice-min), 1fr));
    }
    app-radio-tile {
      --radio-tile-heading-line: var(--space-24);
    }
    .two {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--side-panel);
      gap: var(--space-32);
      align-items: start;
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      min-inline-size: 0;
      padding: var(--space-32);
    }
    .follows {
      display: flex;
      gap: var(--space-8);
      margin: 0;
      color: var(--text2);
    }
    .follows app-icon {
      flex: none;
      margin-block-start: var(--space-4);
      color: var(--text3);
    }
    .fixed {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      margin: 0;
      color: var(--text2);
    }
    .fixed b {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
    .describe {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    .describe p {
      margin: 0;
    }
    .files {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
    }
    .files .wl-label {
      margin: 0;
    }
    .optional {
      font-weight: var(--fw-regular);
      color: var(--text3);
    }
    .attach {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8) var(--space-12);
    }
    .quiet {
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .send {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-10) var(--space-16);
      padding-block-start: var(--space-4);
    }
    .send p {
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--space-14);
      padding: var(--space-24);
    }
    .side h2 {
      margin: 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-strong);
    }
    .steps {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      margin: 0 0 var(--space-8);
      padding: 0;
      list-style: none;
      counter-reset: step;
    }
    .steps li {
      display: grid;
      grid-template-columns: var(--step) minmax(0, 1fr);
      gap: var(--space-10);
      color: var(--text2);
      counter-increment: step;
    }
    .steps li::before {
      content: counter(step);
      display: grid;
      place-items: center;
      inline-size: var(--step);
      block-size: var(--step);
      border-radius: 50%;
      box-shadow: var(--ring-hairline);
      font-size: var(--fs-caption);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    @container sheet (width < 1000px) {
      .two {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (width < 640px) {
      .form {
        padding: var(--space-20) var(--space-16);
      }
    }
  `,
})
export class PortalNewRequestPage {
  protected readonly store = inject(PortalStore);
  private readonly client = inject(PortalClient);
  private readonly router = inject(Router);
  private readonly tasks = inject(PendingTasks);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly files = new ChosenFiles(() => this.store.maxBytes());
  protected readonly filesHint = (max: number) =>
    $localize`Screenshots, photos or logs, up to ${sizeWords(max)}:limit: each.`;
  protected readonly tile = (product: PortalProject) => ({
    id: product.id,
    key: initials(product.name),
  });
  protected readonly filesLabel = $localize`Files to send`;
  /** The chosen product's id: `?product=` when it is one of the company's, the only one, else none yet. */
  protected readonly product = linkedSignal(() => {
    const products = this.store.projects();
    const asked = products.find((each) => each.id === this.query.get('product'));
    return asked?.id ?? (products.length === 1 ? products[0]!.id : '');
  });
  protected readonly chosen = computed(
    () => this.store.projects().find((each) => each.id === this.product()) ?? null,
  );
  protected readonly kinds = computed(() => this.chosen()?.kinds ?? []);
  /** The chosen kind; a product with one kind needs no choice. */
  protected readonly kind = linkedSignal(() => {
    const kinds = this.kinds();
    return kinds.length === 1 ? kinds[0]!.id : '';
  });
  protected readonly follows = signal(
    /^\d{1,9}$/.test(this.query.get('follows') ?? '') ? Number(this.query.get('follows')) : null,
  );
  protected readonly followsTitle = computed(
    () => this.store.requests().find((row) => row.number === this.follows())?.title ?? null,
  );
  /** The way back: Requests, or the product where the company has one. */
  protected readonly back = computed(() =>
    this.store.projects().length === 1 ? this.store.projects()[0]!.name : $localize`Requests`,
  );
  protected readonly productError = signal<string | null>(null);
  protected readonly kindError = signal<string | null>(null);
  protected readonly titleError = signal<string | null>(null);
  protected readonly textError = signal<string | null>(null);
  protected readonly refusal = signal<string | null>(null);
  protected readonly busy = signal(false);
  private readonly productField = viewChild<RadioTiles>('productField');
  private readonly kindField = viewChild<RadioTiles>('kindField');
  private readonly titleField = viewChild.required<FormField>('titleField');
  private readonly textField = viewChild.required<DescriptionField>('textField');
  private readonly title = viewChild.required<{ nativeElement: HTMLInputElement }>('title');
  /** The signed-in customer's draft of a new request, kept in the tab (customer review I1): its title and description come back when they return. */
  private readonly person =
    this.store.preview() === null ? (this.store.me()?.person?.id ?? null) : null;
  protected readonly kept = this.readKept();
  /** What the customer writes: the issue's description once sent (one source; owner, 2026-12-17), as Markdown. */
  protected readonly message = signal(this.kept?.message ?? '');

  constructor() {
    // A preview sends nothing: its New request is the portal's start.
    if (this.store.preview() !== null)
      void this.router.navigate(['/support'], { replaceUrl: true });
  }

  private readKept(): { title: string; message: string } | null {
    const kept = this.person ? readDraft(this.person, DRAFT) : null;
    try {
      const draft = kept === null ? null : (JSON.parse(kept) as Partial<Record<string, unknown>>);
      return draft
        ? {
            title: typeof draft['title'] === 'string' ? draft['title'] : '',
            message: typeof draft['message'] === 'string' ? draft['message'] : '',
          }
        : null;
    } catch {
      return null;
    }
  }

  /** Keeps what is typed, or drops the draft once both fields are empty again. */
  protected keepTyped(): void {
    if (!this.person) return;
    const title = this.title().nativeElement.value;
    const message = this.message();
    if (title.trim() || message.trim())
      keepDraft(this.person, DRAFT, JSON.stringify({ title, message }));
    else dropDraft(this.person, DRAFT);
  }

  protected async send(event?: Event): Promise<void> {
    event?.preventDefault();
    if (this.busy()) return;
    this.textField().flush();
    const title = this.title().nativeElement.value.trim();
    const message = this.message().trim();
    this.productError.set(this.product() ? null : $localize`Choose the product.`);
    this.kindError.set(!this.product() || this.kind() ? null : $localize`Choose what kind it is.`);
    this.titleError.set(title ? null : $localize`Give it a title.`);
    this.textError.set(message ? null : $localize`Tell us what you need.`);
    this.refusal.set(null);
    if (this.productError()) return this.productField()?.focus();
    if (this.kindError()) return this.kindField()?.focus();
    if (this.titleError()) return this.titleField().focus();
    if (this.textError()) return this.textField().focus();
    this.busy.set(true);
    const follows = this.follows();
    const answer = await trackPending(this.tasks, () =>
      this.client.post(
        '/requests',
        {
          project: this.product(),
          kind: this.kind(),
          title,
          message,
          ...(follows !== null ? { follows } : {}),
        },
        portalRequestSchema,
      ),
    );
    this.busy.set(false);
    if (answer.ok) {
      if (this.person) dropDraft(this.person, DRAFT);
      this.store.upload(answer.data.number, this.files.files());
      void this.store.refresh();
      // The sent form leaves the history: Back from the request goes where the customer came from, never to an empty New request.
      await this.router.navigate(['/support/requests', answer.data.number], { replaceUrl: true });
      return;
    }
    const fields = answer.error.fields ?? {};
    if (fields['kind']) {
      this.kindError.set($localize`Choose what kind it is.`);
      return this.kindField()?.focus();
    }
    if (fields['project']) {
      this.productError.set($localize`Choose the product.`);
      return this.productField()?.focus();
    }
    if (fields['title']) {
      this.titleError.set($localize`Give it a shorter title.`);
      return this.titleField().focus();
    }
    if (fields['message']) {
      this.textError.set($localize`The message is too long.`);
      return this.textField().focus();
    }
    if (fields['follows']) {
      this.follows.set(null);
      this.refusal.set(
        $localize`The earlier request could not be found. Send it again without it.`,
      );
      return;
    }
    this.refusal.set($localize`Your request could not be sent. Try again.`);
  }
}
