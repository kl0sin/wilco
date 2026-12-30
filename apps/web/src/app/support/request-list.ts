import { Component, booleanAttribute, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PortalRequestRow } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { ProjectTile } from '../ui/atoms/project-tile';
import { LastChangePipe } from '../ui/format/last-change';
import { PersonDisc, initials } from './portal-marks';
import { StateWords } from './state-words';

/** The company's requests (customer-service prototype, option C): a real table where the list has room (Request, Status, Latest, Opened by) and stacked lines where it has not, by its own width: beside the products' rail it has far less than the page. Each row opens the request: its title, its product's name and "Request 14" (the company's own number, never a key), its state in words, who wrote last and when, and who opened it. With `oneProduct` the product and Opened by are left out, as on a product's own page. `none` is said when there is no row. */
@Component({
  selector: 'app-request-list',
  imports: [Face, LastChangePipe, PersonDisc, ProjectTile, RouterLink, StateWords],
  template: `
    <div class="table" [class.one]="oneProduct()">
      <div class="head" aria-hidden="true">
        <span i18n>Request</span><span i18n>Status</span><span i18n>Latest</span>
        @if (!oneProduct()) {
          <span i18n>Opened by</span>
        }
      </div>
      @if (rows().length) {
        <ul [attr.aria-label]="label()">
          @for (row of rows(); track row.number) {
            <li>
              <a class="req" [routerLink]="['/support/requests', row.number]">
                <span class="what">
                  <b>{{ row.title }}</b>
                  <small>
                    @if (!oneProduct()) {
                      <app-project-tile
                        [project]="{ id: row.project.id, key: tileKey(row.project.name) }"
                        [size]="24"
                      />
                      <!-- The dot in a span of its own: the row's gap falls on both sides of it (design review minor 4). -->
                      <span>{{ row.project.name }}</span><span aria-hidden="true">·</span>
                    }
                    <span i18n>Request {{ row.number }}</span>
                  </small>
                </span>
                <span class="meta">
                  <span class="state"><app-state-words [state]="row.state" /></span>
                  <span class="last">
                    <!-- Who wrote last, with their face and verb, finished rows too (customer review M1): a team reply by its face, a customer's message by the disc. -->
                    @if (row.lastByTeam) {
                      <app-face
                        [person]="{ id: row.lastBy, name: row.lastBy, image: null }"
                        [size]="20"
                        decorative
                      />
                    } @else {
                      <app-person-disc [name]="row.lastBy" [size]="20" />
                    }
                    <span>
                      @let last = row.lastByYou ? you : row.lastBy;
                      @if (row.lastByTeam) {
                        <ng-container i18n
                          ><b>{{ last }}</b> replied</ng-container
                        >
                      } @else {
                        <ng-container i18n
                          ><b>{{ last }}</b> wrote</ng-container
                        >
                      }
                      · {{ row.lastAt | lastChange }}
                    </span>
                  </span>
                  @if (!oneProduct()) {
                    <span class="by"
                      ><span class="narrow" i18n>Opened by </span
                      ><b>
                        @if (row.raisedByYou) {
                          <span class="wide" i18n>You</span><span class="narrow" i18n>you</span>
                        } @else {
                          {{ row.raisedBy }}
                        }
                      </b></span
                    >
                  }
                </span>
              </a>
            </li>
          }
        </ul>
      } @else {
        <p class="none">{{ none() }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      --col-state: 160px;
      --col-last: 230px;
      --col-by: 150px;
      --row-min: 64px;
      display: block;
      container: requests / inline-size;
    }
    .table {
      overflow: hidden;
      border-radius: var(--radius-tile);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .head,
    .req {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--col-state) var(--col-last) var(--col-by);
      align-items: center;
      gap: var(--space-8) var(--space-20);
      padding: var(--space-12) var(--space-20);
    }
    .one .head,
    .one .req {
      grid-template-columns: minmax(0, 1fr) var(--col-state) var(--col-last);
    }
    .head {
      min-block-size: var(--control-lg);
      box-sizing: border-box;
      padding-block: 0;
      font-size: var(--fs-small);
      color: var(--text3);
      box-shadow: var(--divider-below);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li + li {
      box-shadow: var(--divider);
    }
    .req {
      box-sizing: border-box;
      min-block-size: var(--row-min);
      color: var(--text);
      text-decoration: none;
      transition: var(--transition-colors);
    }
    @media (hover: hover) {
      .req:hover {
        background: var(--hover);
      }
    }
    .req:focus-visible {
      outline: var(--focus-ring);
      outline-offset: calc(-1 * var(--focus-offset) - var(--space-2));
    }
    .what {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .what b {
      font-weight: var(--fw-semibold);
    }
    small {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6);
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .meta {
      display: contents;
    }
    .last,
    .by {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .last {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
    .last b,
    .by b {
      font-weight: var(--fw-medium);
      color: var(--text);
    }
    .narrow {
      display: none;
    }
    .none {
      margin: 0;
      padding: var(--space-24) var(--space-20);
      color: var(--text2);
    }
    @container requests (width < 880px) {
      .head {
        display: none;
      }
      .req,
      .one .req {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-6);
        padding-block: var(--space-14);
      }
      .meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-4) var(--space-16);
      }
      .narrow {
        display: inline;
      }
      .wide {
        display: none;
      }
    }
  `,
})
export class RequestList {
  readonly rows = input.required<readonly PortalRequestRow[]>();
  /** Names the list for a screen reader ("Requests"). */
  readonly label = input.required<string>();
  readonly none = input.required<string>();
  readonly oneProduct = input(false, { transform: booleanAttribute });
  protected readonly tileKey = (name: string) => initials(name);
  protected readonly you = $localize`You`;
}
