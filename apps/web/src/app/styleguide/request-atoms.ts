import { Component } from '@angular/core';
import { CustomerFace } from '../ui/atoms/customer-face';
import { RequestMark } from '../ui/atoms/request-mark';
import { RequestTime, type RequestTimeWords } from '../ui/atoms/request-time';
import { requestStateWords } from '../ui/format/request-time';
import type { RequestMark as Mark } from '@wilco/contracts';

/** A customer's request's atoms (Customer Service design, "Keeping requests in sight"; prototype round 3): the company's mark in ink, a 24-character short name and a 40-character name; the time in its three tones (plain, soon with the orange ring and the words in ink, late in the blocked chip's tint) whole and short; the request's state in the team's words ("Fixed, not out yet" with the solved-when-shipped design); the customer's dashed face at its three sizes. Invented data only. */
@Component({
  selector: 'app-request-atoms',
  imports: [CustomerFace, RequestMark, RequestTime],
  template: `
    <h3 i18n>The company's mark: a short name, 24 characters, and 40 in a narrow cell</h3>
    <ul class="row">
      @for (mark of marks; track mark; let last = $last) {
        <li [class.narrow]="last"><app-request-mark [mark]="mark" /></li>
      }
    </ul>

    <h3 i18n>The time: plain, due soon, late; whole and short</h3>
    <ul class="row">
      @for (time of times; track time.text) {
        <li><app-request-time [time]="time" /></li>
        @if (time.short) {
          <li><app-request-time [time]="time" [short]="true" /></li>
        }
      }
    </ul>

    <h3 i18n>The request's state in the team's words</h3>
    <ul class="row">
      @for (state of states; track state) {
        <li>{{ words(state) }}</li>
      }
    </ul>

    <h3 i18n>The customer's face, never a colleague's</h3>
    <ul class="row">
      <li class="who">
        <app-customer-face [name]="'Lena P.'" [size]="20" /><span>{{ 'Lena P.' }}</span>
      </li>
      <li class="who">
        <app-customer-face [name]="'Marek D.'" [size]="24" /><span>{{ 'Marek D.' }}</span>
      </li>
      <li class="who">
        <app-customer-face [name]="'Ola S.'" [size]="28" /><span>{{ 'Ola S.' }}</span>
      </li>
    </ul>
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12) var(--space-24);
      margin: 0 0 var(--space-16);
      padding: 0;
      list-style: none;
    }
    .narrow {
      --sample-narrow: 160px;
      max-inline-size: var(--sample-narrow);
      display: flex;
    }
    .who {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
  `,
})
export class RequestAtoms {
  protected readonly states: readonly Mark['state'][] = [
    'with_team',
    'team_replied',
    'fixed',
    'solved',
    'closed',
  ];
  protected readonly words = requestStateWords;
  protected readonly marks = [
    'Northwind',
    'Oakline Freight Partners',
    'Oakline Freight and Haulage Partners Ltd',
  ];
  protected readonly times: readonly RequestTimeWords[] = [
    { text: $localize`Waiting 2 days`, short: null, tone: 'plain' },
    { text: $localize`Solve by Thu 16:00`, short: $localize`By Thu 16:00`, tone: 'plain' },
    { text: $localize`Reply due in 40 min`, short: $localize`Due in 40 min`, tone: 'soon' },
    { text: $localize`Reply 2 h late`, short: $localize`2 h late`, tone: 'late' },
  ];
}
