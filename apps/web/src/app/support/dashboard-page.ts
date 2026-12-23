import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PortalProject, PortalRequestRow } from '@wilco/contracts';
import { Lexer, type Token } from 'marked';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { ProjectTile } from '../ui/atoms/project-tile';
import { PageHeader } from '../ui/molecules/page-header';
import { PortalGlyph } from './portal-glyph';
import { initials } from './portal-marks';
import { PortalStore } from './portal.store';
import { ProductCard, ProductFacts } from './product-card';
import { RequestList } from './request-list';
import { finished, stopped } from './state-words';

/** The first block of a product's information as plain words: its Markdown marks and link addresses dropped. Read with the lexer the information is drawn with. */
export function firstLine(info: string): string {
  const first = Lexer.lex(info).find((token) => token.type !== 'space');
  const plain = (list: readonly Token[]): string =>
    list
      .map((token) =>
        'tokens' in token && token.tokens ? plain(token.tokens) : 'text' in token ? token.text : '',
      )
      .join('');
  return first ? plain([first]).replace(/\s+/g, ' ').trim() : '';
}

/** The status filter's choices (customer-service prototype): open (not finished), the team replied, with the team, finished. No counts. */
export type ShowFilter = 'open' | 'team_replied' | 'with_team' | 'done';

export function shown(rows: readonly PortalRequestRow[], show: ShowFilter): PortalRequestRow[] {
  return rows.filter((row) =>
    show === 'open'
      ? !finished(row.state)
      : show === 'done'
        ? finished(row.state)
        : row.state === show,
  );
}

/** The portal's start (Customer Service design, "The portal"; prototype option C, approved): the company's requests first, with its products beside them in a rail; beyond three products each is one row that opens; on a narrow sheet the products' hours and phone numbers fold above the list. A company with one product opens on that product's page instead: the product, its requests and how to reach the team beside them. No New request and no "Ask about" in a team member's preview. */
@Component({
  selector: 'app-portal-dashboard-page',
  imports: [
    ButtonDirective,
    Icon,
    NgTemplateOutlet,
    PageHeader,
    PortalGlyph,
    ProductCard,
    ProductFacts,
    ProjectTile,
    RequestList,
    RouterLink,
  ],
  template: `
    @let me = store.me()!;
    @let products = store.projects();
    @if (single(); as product) {
      <!-- The portal's one page header, as the dashboard and New request have it (design review I1): the product's tile and name, the rule, the information's first line, New request. -->
      <app-page-header [lead]="firstLine(product.info) || undefined">
        <div heading class="product-title">
          <app-project-tile [project]="tile(product)" [size]="48" />
          <h1 class="wl-page-title">{{ product.name }}</h1>
        </div>
        @if (store.mayWrite()) {
          <a
            actions
            appButton="ink"
            size="xl"
            [routerLink]="['/support/new']"
            [queryParams]="{ product: product.id }"
            ><app-icon name="plus" [size]="14" /><span i18n>New request</span></a
          >
        }
      </app-page-header>
      <div class="two help-first">
        <div class="main">
          @if (store.alone()) {
            <h2 class="wl-heading-section" i18n>Your requests</h2>
          } @else {
            <h2 class="wl-heading-section" i18n>Requests from {{ me.company.name }}</h2>
          }
          <ng-container *ngTemplateOutlet="filters" />
          <app-request-list [rows]="rows()" [label]="listLabel" [none]="none()" oneProduct />
          <ng-container *ngTemplateOutlet="more" />
        </div>
        <aside class="wl-card side" aria-labelledby="portal-help">
          <h2 id="portal-help" i18n>Getting help</h2>
          <app-product-facts [product]="product" />
          <p class="names">
            @if (store.alone()) {
              <ng-container i18n
                >Only you and {{ me.organisation.name }} see these requests.</ng-container
              >
            } @else {
              <ng-container i18n
                >Everyone at {{ me.company.name }} sees these requests:
                <b>{{ stopped(store.people()) }}</b></ng-container
              >
            }
          </p>
        </aside>
      </div>
    } @else {
      <div class="two" [class.with-rail]="products.length > 0">
        <div class="main">
          <app-page-header heading="Requests" i18n-heading>
            <span lead>
              @if (store.alone()) {
                <ng-container i18n>Everything you asked {{ me.organisation.name }}.</ng-container>
              } @else {
                <ng-container i18n
                  >Everything {{ me.company.name }} asked {{ me.organisation.name }}.</ng-container
                >
              }
            </span>
            @if (store.mayWrite()) {
              <a actions appButton="ink" size="xl" routerLink="/support/new"
                ><app-icon name="plus" [size]="14" /><span i18n>New request</span></a
              >
            }
          </app-page-header>
          @if (products.length) {
            <div class="wl-card fold">
              <button
                type="button"
                class="toggle"
                [attr.aria-expanded]="fold()"
                [attr.aria-controls]="fold() ? 'portal-hours' : null"
                (click)="fold.set(!fold())"
              >
                <span
                  ><app-portal-glyph name="phone" /><ng-container i18n
                    >Hours and phone numbers</ng-container
                  ></span
                >
                <app-icon class="chevron" name="chevron-down" [size]="10" />
              </button>
              @if (fold()) {
                <ul id="portal-hours">
                  @for (product of products; track product.id) {
                    <li>
                      <b>{{ product.name }}</b>
                      <app-product-facts [product]="product" noLink />
                    </li>
                  }
                </ul>
              }
            </div>
          } @else {
            <p class="nothing" i18n>
              No products to ask about yet. Your contact at {{ me.organisation.name }} can open them
              for you.
            </p>
          }
          <ng-container *ngTemplateOutlet="filters" />
          <app-request-list [rows]="rows()" [label]="listLabel" [none]="none()" />
          <ng-container *ngTemplateOutlet="more" />
        </div>
        @if (products.length) {
          <aside class="wl-card rail" [class.compact]="compact()" aria-labelledby="portal-products">
            <h2 id="portal-products" i18n>Your products</h2>
            @for (product of products; track product.id) {
              <app-product-card [product]="product" [row]="compact()" [ask]="store.mayWrite()" />
            }
          </aside>
        }
      </div>
    }

    <ng-template #filters>
      @if (store.requests().length) {
        <div class="wl-segmented filters" role="group" aria-label="Show" i18n-aria-label>
          @for (option of options; track option.value) {
            <button
              type="button"
              appButton="ghost"
              size="sm"
              [attr.aria-pressed]="show() === option.value"
              (click)="show.set(option.value)"
            >
              {{ option.label }}
            </button>
          }
        </div>
      }
    </ng-template>
    <ng-template #more>
      @if (store.hasMore()) {
        <div class="more">
          <button type="button" appButton="line" size="md" (click)="store.more()" i18n>
            Show more
          </button>
        </div>
      }
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
    .two {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-32);
      align-items: start;
    }
    .two.with-rail,
    .two.help-first {
      grid-template-columns: minmax(0, 1fr) var(--side-panel);
    }
    .main {
      min-inline-size: 0;
    }
    .filters {
      margin-block-end: var(--space-16);
    }
    /* On a phone the four choices take one line down to 360 px, whichever is pressed (role scan 2026-12-20 and its review): the small button's pad, 12, gives way to 4, the largest that holds 360; each stays at least 24 px wide. Narrower still, they wrap whole. */
    @media (width < 640px) {
      .filters button {
        --button-pad: var(--space-4);
      }
    }
    .more {
      display: flex;
      justify-content: center;
      margin-block-start: var(--space-16);
    }
    .nothing {
      margin: 0 0 var(--space-24);
      color: var(--text2);
    }
    h2 {
      margin: 0;
    }
    .main > h2 {
      margin-block-end: var(--space-12);
    }
    .rail {
      display: flex;
      flex-direction: column;
      padding: var(--space-8) var(--space-24);
    }
    .rail > h2,
    .side > h2 {
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-strong);
    }
    .rail > h2 {
      margin: var(--space-16) 0 var(--space-4);
    }
    .rail.compact {
      padding-block-end: var(--space-12);
    }
    .rail.compact > h2 {
      margin-block-end: var(--space-8);
    }
    .rail > app-product-card + app-product-card {
      box-shadow: var(--divider);
    }
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--space-14);
      padding: var(--space-24);
    }
    .names {
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .names b {
      font-weight: var(--fw-medium);
      color: var(--text);
    }
    .product-title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-12);
    }
    .fold {
      display: none;
      margin-block-end: var(--space-16);
      padding: 0 var(--space-16);
    }
    .toggle {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      inline-size: 100%;
      min-block-size: var(--control-xl);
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
    .toggle > span {
      display: inline-flex;
      flex: 1;
      align-items: center;
      gap: var(--space-8);
      font-weight: var(--fw-semibold);
    }
    .toggle app-portal-glyph,
    .chevron {
      color: var(--text2);
    }
    .toggle[aria-expanded='true'] .chevron {
      transform: rotate(180deg);
    }
    .fold ul {
      display: flex;
      flex-direction: column;
      gap: var(--space-14);
      margin: 0;
      padding: 0 0 var(--space-16);
      list-style: none;
    }
    .fold li {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    @container sheet (width < 1000px) {
      .two.with-rail,
      .two.help-first {
        grid-template-columns: minmax(0, 1fr);
      }
      .fold {
        display: block;
      }
      .rail {
        display: none;
      }
      /* One product: how to reach the team comes before the list. */
      .help-first > aside {
        order: -1;
      }
    }
  `,
})
export class PortalDashboardPage {
  protected readonly store = inject(PortalStore);
  protected readonly show = signal<ShowFilter>('open');
  /** The hours and phone numbers are made only while their fold is open: a closed fold holds no stop. */
  protected readonly fold = signal(false);
  protected readonly listLabel = $localize`Requests`;
  protected readonly options: readonly { value: ShowFilter; label: string }[] = [
    { value: 'open', label: $localize`Open` },
    { value: 'team_replied', label: $localize`The team replied` },
    { value: 'with_team', label: $localize`With the team` },
    { value: 'done', label: $localize`Finished` },
  ];
  /** The one product of a company that has one. */
  protected readonly single = computed(() => {
    const products = this.store.projects();
    return products.length === 1 ? products[0]! : null;
  });
  protected readonly compact = computed(() => this.store.projects().length > 3);
  protected readonly rows = computed(() => shown(this.store.requests(), this.show()));
  protected readonly none = computed(() => {
    if (!this.store.requests().length) return $localize`No requests yet.`;
    switch (this.show()) {
      case 'open':
        return this.store.mayWrite()
          ? $localize`Nothing open. Use New request to ask something.`
          : $localize`Nothing open.`;
      case 'team_replied':
        return $localize`No new answers from the team.`;
      case 'with_team':
        return $localize`Nothing is with the team.`;
      case 'done':
        return $localize`Nothing finished yet.`;
    }
  });

  protected tile(product: PortalProject) {
    return { id: product.id, key: initials(product.name) };
  }

  protected readonly stopped = stopped;
  /** The information's first block, as plain words, under the product's name. */
  protected readonly firstLine = firstLine;
}
