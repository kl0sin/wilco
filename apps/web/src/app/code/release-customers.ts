import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CodeRelease, CodeReleaseCustomer } from '@wilco/contracts';
import { IssueKey } from '../ui/atoms/issue-key';
import { RequestMark } from '../ui/atoms/request-mark';
import { NOW } from '../ui/format/now';
import { VIEWER_ZONE, clockWords, nearDay } from '../ui/format/request-time';

/** "Lena P. and Marek D.", in the locale's words. */
export function peopleWords(people: readonly string[], locale = 'en-US'): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(people);
}

/** "No one at Northwind gets the email", by the company's short name: a request with nobody left to mail. */
export const nobodyWords = (customer: CodeReleaseCustomer): string =>
  $localize`No one at ${customer.company.mark}:company: gets the email`;

/** What a customer of a release waits for, at the row's end (solved-when-shipped design, "The release page and the Ship dialog"). */
export function customerWords(customer: CodeReleaseCustomer, now: Date, locale = 'en-US'): string {
  const who = peopleWords(customer.people, locale);
  const one = customer.people.length === 1;
  switch (customer.hears) {
    case 'told': {
      if (!customer.people.length)
        return $localize`No one at ${customer.company.mark}:company: got the email`;
      // "Thu 16:00" within six days, else "Tue 1 Dec, 16:00", as the request page says it.
      const at = customer.toldAt ?? '';
      const day = nearDay(at, now, VIEWER_ZONE, locale);
      const time = clockWords(at, VIEWER_ZONE, locale);
      const when = day.includes(' ') ? `${day}, ${time}` : `${day} ${time}`;
      // A won't-do request was told it is closed, as its mail said (CS D2 review, minor 6).
      return customer.closed
        ? $localize`${who}:names: heard it is closed ${when}:when:`
        : $localize`${who}:names: heard it is solved ${when}:when:`;
    }
    case 'at_done':
      if (!customer.people.length) return nobodyWords(customer);
      return one
        ? $localize`${who}:names: hears it when ${customer.key}:key: is Done`
        : $localize`${who}:names: hear it when ${customer.key}:key: is Done`;
    case 'fix_open':
      return $localize`Its fix is in progress`;
    case 'request_open':
      return $localize`Its fix is Done; the request is not Done yet`;
    case 'later': {
      // A blocker open again since the request's Done comes first: it holds the request until it is Done again (owner, 2026-12-22). In this very release (by environments, on staging) it is no "also" (reopened review, minor 7).
      if (customer.reopened !== null)
        return customer.fixedBy.includes(customer.reopened)
          ? $localize`Waits for ${customer.reopened}:key:, open again`
          : $localize`Also waits for ${customer.reopened}:key:, open again`;
      const release = customer.later ?? $localize`work in another project`;
      return $localize`Also waits for ${release}:release:`;
    }
    case 'nobody':
      return nobodyWords(customer);
    case 'ship':
      return one
        ? $localize`${who}:names: hears it is solved at the ship`
        : $localize`${who}:names: hear it is solved at the ship`;
  }
}

let cards = 0;

/**
 * The customers a release names (solved-when-shipped design, "The release page and the Ship dialog"): "Customers waiting for it" on a planned or open release, "Customers it reached" on a shipped one, between Description and Issues. One card in the release rows' look: the company mark, the request's key, its title (a link) with "Request 14 · fixed by DSP-55" under it, and at the end what it waits for; the last line says when requests the reader cannot read are left out. Names, never a count; the page draws it only when it names someone or some are hidden. Under 640 a row stacks: mark and key, title, facts, then the words.
 */
@Component({
  selector: 'app-release-customers',
  imports: [IssueKey, RequestMark, RouterLink],
  template: `
    @let r = release();
    <section [attr.aria-labelledby]="uid">
      <div class="head">
        <h2 [id]="uid">
          @if (reached()) {
            <ng-container i18n>Customers it reached</ng-container>
          } @else {
            <ng-container i18n>Customers waiting for it</ng-container>
          }
        </h2>
      </div>
      <p class="lead">
        @if (reached()) {
          <ng-container i18n>Requests whose fix went out with {{ r.name }}.</ng-container>
        } @else if (r.shipsTo; as shipsTo) {
          <ng-container i18n
            >Requests whose fix is in {{ r.name }}. Each customer hears it is solved when
            {{ r.name }} reaches {{ shipsTo.name }}.</ng-container
          >
        } @else {
          <ng-container i18n
            >Requests whose fix is in {{ r.name }}. Each customer hears it is solved when
            {{ r.name }} ships.</ng-container
          >
        }
      </p>
      <div class="wl-card card">
        @if (r.customers.length) {
          <ul class="rows">
            @for (one of r.customers; track one.key) {
              <li class="row">
                <app-request-mark [mark]="one.company.mark" />&ngsp;<app-issue-key
                  [key]="one.key"
                />&ngsp;<span class="words"
                  ><a class="title" [routerLink]="['/issues', one.key]">{{ one.title }}</a
                  >&ngsp;<small>{{ facts(one) }}</small></span
                >&ngsp;<span class="at">{{ said(one) }}</span>
              </li>
            }
          </ul>
        }
        @if (r.customersHidden) {
          <p class="hidden">
            @if (reached()) {
              <ng-container i18n>It reached customers of requests you cannot see too.</ng-container>
            } @else {
              <ng-container i18n
                >Customers of requests you cannot see wait for it too.</ng-container
              >
            }
          </p>
        }
      </div>
    </section>
  `,
  styleUrls: ['./release-rows.css'],
  styles: `
    .lead {
      margin: calc(-1 * var(--space-4)) 0 var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* One set of columns for every row (a subgrid): the keys and titles line up whatever the company's name. */
    .rows {
      display: grid;
      grid-template-columns: auto minmax(var(--space-72), max-content) minmax(0, 1fr) auto;
      column-gap: var(--space-10);
    }
    .rows .row {
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      padding-block: var(--space-10);
    }
    .row .words {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-inline-size: 0;
    }
    .title {
      align-self: start;
    }
    small {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* Whole words beside the title, wrapped rather than cut. */
    .row .at {
      max-inline-size: calc(var(--space-72) * 4);
      white-space: normal;
      text-align: end;
    }
    .hidden {
      margin: 0;
      padding: var(--space-10) var(--space-20) var(--space-6);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .rows + .hidden {
      box-shadow: var(--divider);
    }
    @media (width < 640px) {
      .rows {
        display: block;
      }
      .rows .row {
        grid-template-columns: auto minmax(0, 1fr);
      }
      .row .words,
      .row .at {
        grid-column: 1 / -1;
      }
      .row .at {
        max-inline-size: none;
        text-align: start;
      }
      .hidden {
        padding-inline: var(--space-16);
      }
    }
  `,
})
export class ReleaseCustomers {
  readonly release = input.required<CodeRelease>();
  protected readonly uid = `wl-release-customers-${++cards}`;
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly reached = computed(() => this.release().state === 'shipped');

  /** "Request 14 · fixed by DSP-55", or "Request 14" when the request itself is all of its fix here. */
  protected facts(one: CodeReleaseCustomer): string {
    return one.fixedBy.length
      ? $localize`Request ${one.number}:number: · fixed by ${peopleWords(one.fixedBy, this.locale)}:keys:`
      : $localize`Request ${one.number}:number:`;
  }

  protected said(one: CodeReleaseCustomer): string {
    return customerWords(one, this.now(), this.locale);
  }
}
