import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import {
  Component,
  Injectable,
  Injector,
  LOCALE_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { CodeRelease, CodeReleaseCustomer, CodeReleaseShip } from '@wilco/contracts';
import { firstValueFrom } from 'rxjs';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { IssueKey } from '../ui/atoms/issue-key';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { RadioDirective } from '../ui/atoms/radio';
import { RequestMark } from '../ui/atoms/request-mark';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { DialogCard, openDialogCard } from '../ui/molecules/confirm-dialog';
import { CodeStore } from './code.store';
import { nobodyWords, peopleWords } from './release-customers';
import { nextReleaseName, shipVerb, targetDay } from './release-words';

type Choice = CodeReleaseShip['unfinished'];

/** What the dialog says, worked out before it opens. */
export interface ShipAsk {
  heading: string;
  body: string;
  action: string;
  unfinished: readonly CodeRelease['issues'][number][];
  move: string;
  moveNote: string;
  outNote: string;
  /** By Done, the customers the release names (solved-when-shipped design), each with what this ship does for it as the unfinished issues move on (`hears`) and as they are taken out (`whenOut`); whether one waits for a later release too; whether someone hears among the requests the reader cannot read, under each choice. The Cut names none. */
  customers: readonly CodeReleaseCustomer[];
  customersLater: boolean;
  /** One waits for work the reader cannot read (a later release or a blocker open again), or for another project's environment: never called a later release. */
  customersElsewhere: boolean;
  /** One waits for a blocker open again since its request's Done (owner, 2026-12-22). */
  customersReopened: boolean;
  hiddenHear: { readonly move: boolean; readonly out: boolean };
  run: (choice: Choice) => Promise<void>;
}

/** The 409 codes of Ship and Cut in words (design, "Words the prototype does not draw"). */
const REFUSED: Readonly<Record<string, string>> = {
  release_open: $localize`A release is open already: it ships first.`,
  nothing_to_cut: $localize`Nothing waits to be cut.`,
  release_not_next: $localize`Only the next release ships.`,
};

/**
 * Ship (by Done) or Cut (by environments) with unfinished work (release planning design, "Ship and Cut with unfinished work"; the prototype's `dialogHtml`), on the End sprint pattern: the question, what happens, the planned issues it leaves behind as rows, then "Where they go": "Move to 2.6" (chosen) or "Take out of any release". Without unfinished issues, the sentence alone. By Done, after them, "They hear their request is solved" (solved-when-shipped design): a row per request this ship tells under the chosen option (the company mark, the key, who gets the mail, "Request 14, Route export leaves out the last stop"; taken out, also those whose hold the take-out ends, "About 10 minutes after the ship" where the minute pass tells it), "One email each, with a link to their request.", and lines for a customer whose fix is in a later release too, waits for work in another project or for an issue open again, and for requests the reader cannot read, when one of those hears; absent when nobody hears. The rows share their columns, so the keys and names line up whatever the company's name. Cancel has first focus; the action is in ink (orange stays on the page's button); it stays busy with Escape held until the answer. Under 640 the actions stack (the dialog card).
 */
@Component({
  selector: 'app-ship-dialog',
  imports: [ButtonDirective, DialogCard, IssueKey, RadioDirective, RequestMark, StatusGlyph],
  template: `
    <app-dialog-card [heading]="data.heading">
      {{ data.body }}
      @let hears = told().length > 0 || data.hiddenHear[choice()];
      @if (data.unfinished.length || hears) {
        <div cardExtra>
          @if (data.unfinished.length) {
            <ul class="rows">
              @for (issue of data.unfinished; track issue.key) {
                <li>
                  <app-status-glyph [color]="issue.status.color" /><app-issue-key
                    [key]="issue.key"
                  /><span class="title">{{ issue.title }}</span>
                </li>
              }
            </ul>
            <fieldset>
              <legend i18n>Where they go</legend>
              <label class="choice">
                <input
                  type="radio"
                  appRadio
                  name="unfinished"
                  value="move"
                  [checked]="choice() === 'move'"
                  (change)="choice.set('move')"
                />
                <span
                  >{{ data.move }}&ngsp;<small>{{ data.moveNote }}</small></span
                >
              </label>
              <label class="choice">
                <input
                  type="radio"
                  appRadio
                  name="unfinished"
                  value="out"
                  [checked]="choice() === 'out'"
                  (change)="choice.set('out')"
                />
                <span
                  ><ng-container i18n>Take out of any release</ng-container>&ngsp;<small>{{
                    data.outNote
                  }}</small></span
                >
              </label>
            </fieldset>
          }
          @if (hears) {
            <section class="customers" aria-labelledby="ship-customers">
              <h3 id="ship-customers" i18n>They hear their request is solved</h3>
              @if (told().length) {
                <ul class="rows">
                  @for (one of told(); track one.key) {
                    <li class="customer">
                      <app-request-mark [mark]="one.company.mark" />&ngsp;<app-issue-key
                        [key]="one.key"
                      />&ngsp;<span class="who"
                        ><span class="title">{{ who(one) }}</span
                        >&ngsp;<small i18n>Request {{ one.number }}, {{ one.title }}</small>
                        @if (one.whenOut === 'pass') {
                          &ngsp;<small i18n>About 10 minutes after the ship</small>
                        }
                      </span>
                    </li>
                  }
                </ul>
              }
              @if (mailed()) {
                <p i18n>One email each, with a link to their request.</p>
              }
              @if (data.customersLater) {
                <p i18n>
                  Customers whose fix is also in a later release hear it when that one ships.
                </p>
              }
              @if (data.customersElsewhere) {
                <p i18n>
                  Customers whose fix also waits for work in another project hear it when that work
                  ships.
                </p>
              }
              @if (data.customersReopened) {
                <p i18n>
                  Customers whose fix has an issue open again hear it once that issue is done again
                  and ships.
                </p>
              }
              @if (data.hiddenHear[choice()]) {
                <p i18n>Customers of requests you cannot see hear it too.</p>
              }
            </section>
          }
        </div>
      }
      <button
        type="button"
        cardAction
        appButton
        data-autofocus
        [unavailable]="busy()"
        (click)="ref.close()"
        i18n
      >
        Cancel
      </button>
      <button type="button" cardAction appButton="ink" [busy]="busy()" (click)="act()">
        {{ data.action }}
      </button>
    </app-dialog-card>
  `,
  styles: `
    .rows {
      margin: var(--space-12) 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      grid-template-columns: var(--space-14) var(--space-72) minmax(0, 1fr);
      column-gap: var(--space-10);
      align-items: center;
      min-block-size: var(--control-lg);
      box-shadow: var(--divider);
    }
    li:first-child {
      box-shadow: none;
    }
    .title {
      color: var(--text);
      font-weight: var(--fw-medium);
      overflow-wrap: anywhere;
    }
    fieldset {
      display: grid;
      gap: var(--space-8);
      margin: var(--space-16) 0 0;
      padding: 0;
      border: 0;
    }
    legend {
      margin-block-end: var(--space-8);
      padding: 0;
      font-weight: var(--fw-semibold);
    }
    .choice {
      display: grid;
      grid-template-columns: var(--space-16) minmax(0, 1fr);
      column-gap: var(--space-10);
      align-items: start;
      cursor: pointer;
    }
    .choice input {
      margin-block-start: var(--space-2);
    }
    .choice span {
      display: grid;
      color: var(--text);
      font-weight: var(--fw-medium);
    }
    small {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-regular);
      color: var(--text2);
    }
    .customers {
      margin-block-start: var(--space-16);
    }
    h3 {
      margin: 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
    }
    /* One set of columns for every row (a subgrid): the keys and who gets the mail line up whatever the company's name. */
    .customers .rows {
      display: grid;
      grid-template-columns: auto var(--space-72) minmax(0, 1fr);
      column-gap: var(--space-10);
      margin-block-start: var(--space-4);
    }
    li.customer {
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      padding-block: var(--space-8);
    }
    .who {
      display: grid;
      gap: var(--space-2);
      min-inline-size: 0;
    }
    .customers p {
      margin: var(--space-8) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    @media (width < 640px) {
      li {
        grid-template-columns: var(--space-14) var(--space-56) minmax(0, 1fr);
      }
      .customers .rows {
        display: block;
      }
      li.customer {
        grid-template-columns: auto minmax(0, 1fr);
      }
      li.customer .who {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class ShipDialog {
  protected readonly data = inject<ShipAsk>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly choice = signal<Choice>('move');
  protected readonly busy = signal(false);
  private readonly locale = inject(LOCALE_ID);
  /** The requests this ship tells under the chosen option: as the unfinished issues move on, those whose customers hear and those with nobody left to mail; taken out, also those whose hold that ends (a pass row is never told as they move on). */
  protected readonly told = computed(() =>
    this.choice() === 'out'
      ? this.data.customers.filter((one) => one.whenOut !== null)
      : this.data.customers.filter((one) => one.hears === 'ship' || one.hears === 'nobody'),
  );
  /** An email goes to someone: "One email each" says how. */
  protected readonly mailed = computed(() => this.told().some((one) => one.people.length > 0));

  /** Who gets the mail, or "No one at Northwind gets the email". */
  protected who(one: CodeReleaseCustomer): string {
    return one.people.length ? peopleWords(one.people, this.locale) : nobodyWords(one);
  }

  protected async act(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.ref.disableClose = true;
    try {
      await this.data.run(this.choice());
    } finally {
      this.ref.disableClose = false;
      this.ref.close(true);
    }
  }
}

/** Opens the Ship or Cut dialog for a project's next release (the Releases card, the release page, the project command), reading the release first for its unfinished issues and Releases for the one after it; ships by the real name and says it in a toast. One at a time. */
@Injectable({ providedIn: 'root' })
export class ShipRelease {
  private readonly dialog = inject(Dialog);
  private readonly code = inject(CodeStore);
  private readonly toasts = inject(ToastService);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private asking = false;

  /** True once shipped or cut. `customerService`: the project takes customer requests, which join a release by code or plan, not by Done alone (solved-when-shipped design). */
  async ask(project: string, returnTo?: HTMLElement, customerService = false): Promise<boolean> {
    if (this.asking) return false;
    this.asking = true;
    try {
      await this.code.loadReleases(project);
      const list = this.code.releases(project);
      if (!list) return this.fail();
      const name = list.next.name;
      await this.code.loadRelease(project, name);
      const release = this.code.release(project, name);
      if (!release) return this.fail();
      const ask = this.words(
        release,
        list.later[0] ?? null,
        [...list.later.map((one) => one.name), ...list.releases.map((one) => one.name)],
        customerService,
      );
      let done = false;
      ask.run = async (choice) => {
        done = await this.ship(project, release, choice);
      };
      const ref = openDialogCard<boolean, ShipAsk, ShipDialog>(
        this.dialog,
        ShipDialog,
        ask,
        returnTo,
      );
      await firstValueFrom(ref.closed);
      // Shipped or cut, the button that opened it goes (or another release's takes its place): focus that fell with it goes to the page's heading.
      if (done) refocusAfterRender(this.injector, returnTo?.closest('app-page') ?? document.body);
      return done;
    } finally {
      this.asking = false;
    }
  }

  private fail(): false {
    this.toasts.show($localize`The release could not be read. Try again.`);
    return false;
  }

  /** The prototype's `dialogHtml` words. */
  private words(
    release: CodeRelease,
    after: { name: string; target: string | null } | null,
    taken: readonly string[],
    customerService: boolean,
  ): ShipAsk {
    const name = release.name;
    const env = release.cutFrom;
    const shipsTo = release.shipsTo?.name ?? '';
    const unfinished = release.issues.filter((one) => one.unfinished);
    const target = after?.target ? targetDay(after.target, this.locale) : null;
    const created = nextReleaseName(name, taken);
    return {
      heading: env ? $localize`Cut ${name}:name:?` : $localize`Ship ${name}:name:?`,
      body: unfinished.length
        ? env
          ? $localize`${name}:name: takes what is on ${env.name}:environment: now and ships when it reaches ${shipsTo}:shipsTo:. These planned issues are not on ${env.name}:environment::`
          : $localize`${name}:name: ships now, with every Done issue in it. These issues are not Done:`
        : env
          ? $localize`${name}:name: takes what is on ${env.name}:environment: now. Every issue in it is there.`
          : $localize`${name}:name: ships now. Every issue in it is Done.`,
      action: shipVerb(env ? 'environments' : 'done', name),
      unfinished,
      move: $localize`Move to ${after?.name ?? created}:release:`,
      moveNote: after
        ? target
          ? $localize`The next release after ${name}:name:, target ${target}:target:.`
          : $localize`The next release after ${name}:name:.`
        : $localize`${created}:release: is planned for them, with no target yet.`,
      outNote: env
        ? $localize`They join a release again when their code reaches ${env.name}:environment:, or when someone plans them.`
        : customerService
          ? $localize`They join a release again when they are Done (a customer’s request when code names it), or when someone plans them.`
          : $localize`They join a release again when they are Done, or when someone plans them.`,
      // By environments, customers hear when the release reaches its last environment, not at the cut: the Cut dialog names none.
      customers: env ? [] : release.customers,
      customersLater:
        !env &&
        release.customers.some(
          (one) =>
            one.hears === 'later' &&
            one.reopened === null &&
            one.later !== null &&
            !one.laterEnvironment,
        ),
      customersElsewhere:
        !env &&
        release.customers.some(
          // Work the reader cannot read, or another project's environment: no release to name (CS D2 review, minor 4).
          (one) =>
            one.hears === 'later' &&
            one.reopened === null &&
            (one.later === null || one.laterEnvironment),
        ),
      customersReopened:
        !env && release.customers.some((one) => one.hears === 'later' && one.reopened !== null),
      hiddenHear: env ? { move: false, out: false } : release.hiddenHear,
      run: () => Promise.resolve(),
    };
  }

  private async ship(project: string, release: CodeRelease, choice: Choice): Promise<boolean> {
    const outcome = await this.code.ship(project, release.name, choice);
    if (outcome.ok) {
      const next = this.code.releases(project)?.next.name ?? '';
      this.toasts.show(
        outcome.value.state === 'open'
          ? $localize`Cut ${release.name}:name:. It ships when it reaches ${outcome.value.shipsTo?.name ?? ''}:environment:.`
          : $localize`Shipped ${release.name}:name:. ${next}:next: is the next release now.`,
        'done',
      );
      return true;
    }
    this.toasts.show(
      outcome.reason === 'refused'
        ? (REFUSED[outcome.code] ?? $localize`The release was not shipped. Try again.`)
        : outcome.reason === 'forbidden'
          ? $localize`You can no longer do this. Your role may have changed.`
          : $localize`The release was not shipped. Try again.`,
    );
    return false;
  }
}
