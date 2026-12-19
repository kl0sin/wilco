import { Component, booleanAttribute, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PortalProject } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { PROSE_STYLES } from '../ui/atoms/prose-styles';
import { ProjectTile } from '../ui/atoms/project-tile';
import { PortalGlyph } from './portal-glyph';
import { portalMarkdown } from './portal-markdown';
import { initials } from './portal-marks';

/** A run of digit groups, brackets allowed around a group, spaces or dashes between, a + before. */
const DIGITS = /\+?\(?\d+\)?(?:[ -]\(?\d+\)?)*/g;
/** A date written with dashes (2026-12-17, 17-12-2026). */
const DATE = /^(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2}-\d{4})$/;

/** A phone number: 7 to 15 digits, either after a + or in three groups or more, and not a date. A bare run of digits (an order number) or two groups is not one. */
function isPhone(run: string): boolean {
  const digits = run.replace(/\D/g, '').length;
  const groups = run.split(/[ -]/).length;
  return digits >= 7 && digits <= 15 && (run.startsWith('+') || groups >= 3) && !DATE.test(run);
}

/** A contact line cut into words and phone numbers, each number with its `tel:` address. */
export function contactParts(line: string): { text: string; tel: string | null }[] {
  const parts: { text: string; tel: string | null }[] = [];
  let at = 0;
  for (const match of line.matchAll(DIGITS)) {
    if (!isPhone(match[0])) continue;
    if (match.index > at) parts.push({ text: line.slice(at, match.index), tel: null });
    parts.push({ text: match[0], tel: `tel:${match[0].replace(/[^\d+]/g, '')}` });
    at = match.index + match[0].length;
  }
  if (at < line.length) parts.push({ text: line.slice(at), tel: null });
  return parts;
}

/** A product's way to reach the team (customer-service prototype): its support hours, its contact line (a phone number is a link to call; the phone glyph only when there is one) and its link, where each is given. */
@Component({
  selector: 'app-product-facts',
  imports: [Icon, PortalGlyph],
  template: `
    @let product = this.product();
    <ul>
      @if (product.supportHours && !noHours()) {
        <li>
          <app-icon name="clock" [size]="14" /><span>{{ product.supportHours }}</span>
        </li>
      }
      @if (product.contact) {
        <li>
          <app-portal-glyph [name]="hasPhone() ? 'phone' : 'chat'" />
          <span>
            @for (part of contact(); track $index) {
              @if (part.tel) {
                <a class="tel" [href]="part.tel">{{ part.text }}</a>
              } @else {
                <span>{{ part.text }}</span>
              }
            }
          </span>
        </li>
      }
      @if (product.link && !noLink()) {
        <li>
          <app-icon name="link" [size]="14" /><span
            ><a [href]="product.link" referrerpolicy="no-referrer">{{ product.link }}</a></span
          >
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      --glyph-nudge: 3px;
      display: block;
    }
    ul {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    li {
      display: flex;
      gap: var(--space-8);
      min-inline-size: 0;
    }
    li > app-icon,
    li > app-portal-glyph {
      flex: none;
      margin-block-start: var(--glyph-nudge);
      color: var(--text3);
    }
    li > span {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    /* At least 24 px high (WCAG 2.5.8) without opening the lines. */
    a {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--space-24);
      margin-block: calc(-1 * var(--space-4));
      color: var(--text);
      font-weight: var(--fw-semibold);
      text-decoration: underline;
      text-underline-offset: var(--glyph-nudge);
    }
    .tel {
      white-space: nowrap;
    }
  `,
})
export class ProductFacts {
  readonly product = input.required<PortalProject>();
  /** Leaves the hours out where the row shows them already. */
  readonly noHours = input(false, { transform: booleanAttribute });
  readonly noLink = input(false, { transform: booleanAttribute });
  protected readonly contact = computed(() => contactParts(this.product().contact));
  protected readonly hasPhone = computed(() => this.contact().some((part) => part.tel !== null));
}

let rows = 0;

/** A product in the dashboard's rail (customer-service prototype, option C): its tile (the initials of the name customers see, never the key), name, information, the facts and "Ask about <name>". `row`: beyond three products, one row (the name and its hours) that opens for the rest. `ask` is false in a preview, where nothing can be sent. */
@Component({
  selector: 'app-product-card',
  imports: [LinkDirective, ProductFacts, ProjectTile, RouterLink, Icon],
  template: `
    @let product = this.product();
    @if (row()) {
      <button
        type="button"
        class="toggle"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? bodyId : null"
        (click)="open.set(!open())"
      >
        <app-project-tile [project]="tile()" [size]="28" />
        <span class="words"
          ><b>{{ product.name }}</b
          ><small>{{ product.supportHours }}</small></span
        >
        <app-icon class="chevron" name="chevron-down" [size]="10" />
      </button>
      @if (open()) {
        <div class="body" [id]="bodyId">
          @if (info() && prose()) {
            <div class="prose info" [innerHTML]="info()"></div>
          }
          <app-product-facts [product]="product" noHours />
          @if (ask()) {
            <div>
              <a
                appLink
                [routerLink]="['/support/new']"
                [queryParams]="{ product: product.id }"
                i18n
                >Ask about {{ product.name }}</a
              >
            </div>
          }
        </div>
      }
    } @else {
      <section [attr.aria-label]="product.name">
        <div class="name">
          <app-project-tile [project]="tile()" [size]="28" />
          <h3>{{ product.name }}</h3>
        </div>
        @if (info() && prose()) {
          <div class="prose info" [innerHTML]="info()"></div>
        }
        <app-product-facts [product]="product" />
        @if (ask()) {
          <div>
            <a appLink [routerLink]="['/support/new']" [queryParams]="{ product: product.id }" i18n
              >Ask about {{ product.name }}</a
            >
          </div>
        }
      </section>
    }
  `,
  styles: `
    :host {
      --row-min: 52px;
      --row-indent: 38px;
      display: block;
    }
    section {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      padding-block: var(--space-20);
    }
    .name {
      display: flex;
      align-items: center;
      gap: var(--space-12);
    }
    h3 {
      margin: 0;
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
      overflow-wrap: anywhere;
    }
    /* The app's rendered Markdown (prose.css), quiet as the prototype's product text. */
    .info {
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .toggle {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      inline-size: 100%;
      min-block-size: var(--row-min);
      padding: 0;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .toggle:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
      border-radius: var(--radius-md);
    }
    .words {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-inline-size: 0;
    }
    .words b {
      font-weight: var(--fw-semibold);
    }
    .words small {
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .chevron {
      flex: none;
      color: var(--text3);
    }
    .toggle[aria-expanded='true'] .chevron {
      transform: rotate(180deg);
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      padding: 0 0 var(--space-16) var(--row-indent);
      font-size: var(--fs-small);
    }
  `,
})
export class ProductCard {
  protected readonly prose = inject(PROSE_STYLES)();
  /** A row's rest is made only while it is open: a closed row holds no stop and nothing that moves. */
  protected readonly open = signal(false);
  protected readonly bodyId = `portal-product-${++rows}`;
  readonly product = input.required<PortalProject>();
  readonly row = input(false, { transform: booleanAttribute });
  readonly ask = input(true, { transform: booleanAttribute });
  protected readonly tile = computed(() => ({
    id: this.product().id,
    key: initials(this.product().name),
  }));
  protected readonly info = computed(() =>
    this.product().info.trim() ? portalMarkdown(this.product().info) : '',
  );
}
