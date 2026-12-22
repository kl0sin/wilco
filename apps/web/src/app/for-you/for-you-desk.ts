import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import type { ForYou, ForYouComing, ForYouItem, ForYouWork } from '@wilco/contracts';
import { forYouWords } from '../session/for-you-words';
import { LinkDirective } from '../ui/atoms/link';
import { ComingStrip } from './coming-strip';
import { DeskRow, type DeskGroup } from './desk-row';

/** Next draws this many rows before "Show all your next work". */
const FIRST_NEXT = 4;
const NO_WORK: ForYouWork = { progress: [], next: [], waiting: [], blocked: [], done: [] };
const WORK_GROUPS = ['progress', 'next', 'waiting', 'blocked', 'done'] as const;

const workOf = (read: ForYou): ForYouWork => read.work ?? NO_WORK;

/** Next as drawn: its first four rows until Show all, all of them once pressed or with four or fewer. */
const nextDrawn = (next: ForYouItem[], showAll: boolean) =>
  showAll ? next : next.slice(0, FIRST_NEXT);

/** The keys J and K walk, in the drawn order: Needs you, In progress, Next as drawn, Waiting on someone else, Blocked, Done lately, then Moved on what you follow. */
export function walkOrder(read: ForYou, showAll: boolean): string[] {
  const work = workOf(read);
  return [
    ...read.needs,
    ...work.progress,
    ...nextDrawn(work.next, showAll),
    ...work.waiting,
    ...work.blocked,
    ...work.done,
    ...read.follow,
  ].map((item) => item.issue.key);
}

const anyComing = (coming: ForYouComing | undefined) =>
  !!coming && coming.sprints.length + coming.releases.length + coming.requests.length > 0;

/**
 * For you's desk (2026-12-21 For you home design, "The desk"): one card holding one table, a hidden caption, the five column names, and each group a row group named by its heading in the design's order, Needs you always (with no rows, "Nothing new since your last look.", or "Nothing needs you." on a first look), the rest only with rows. Each issue is drawn once (the server's rule). Next draws its first four rows, then "Show all your next work"; pressed, the rest arrive with the rows' first-draw fade and focus goes to the fifth. On a phone (`narrow`) the strip of what is coming stands under Needs you. Done lately and Moved have the quiet heading. The card is the size container `desk`: under 1000 px the Plan column goes under the title, under 720 px the column names go and each row stacks. Explicit roles keep the table a table where its cells stack.
 */
@Component({
  selector: 'app-for-you-desk',
  imports: [DeskRow, ComingStrip, LinkDirective],
  template: `
    <div class="wl-card desk-card">
      <table role="table" aria-labelledby="wl-fy-caption">
        <caption id="wl-fy-caption" class="tw:sr-only">
          {{
            words.caption
          }}
        </caption>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col" class="status">{{ words.columns.status }}</th>
            <th role="columnheader" scope="col" class="issue">{{ words.columns.issue }}</th>
            <th role="columnheader" scope="col" class="where">{{ words.columns.where }}</th>
            <th role="columnheader" scope="col" class="plan">{{ words.columns.plan }}</th>
            <th role="columnheader" scope="col" class="when">{{ words.columns.when }}</th>
          </tr>
        </thead>
        @for (group of groups(); track group.id) {
          <tbody role="rowgroup" [attr.aria-labelledby]="group.id">
            <tr role="row" class="group" [class.quiet]="group.quiet">
              <th role="columnheader" scope="colgroup" colspan="5">
                <h2 [id]="group.id">{{ group.name }}</h2>
              </th>
            </tr>
            @for (item of group.items; track item.issue.key) {
              <tr
                appDeskRow
                [class.wl-fade-in]="$index >= group.fadeFrom"
                [item]="item"
                [me]="me()"
                [group]="group.key"
                [open]="item.issue.key === peek()"
                [opened]="touched().has(item.issue.key)"
                [acted]="touched().get(item.issue.key) ?? null"
                [said]="said().get(item.issue.key) ?? null"
                [place]="placeOf()(item)"
                [status]="statusNow().get(item.issue.key) ?? null"
                (release)="release.emit($event)"
              ></tr>
            } @empty {
              <tr role="row">
                <td role="cell" colspan="5" class="note">
                  {{ firstLook() ? words.nothingYet : words.nothing }}
                </td>
              </tr>
            }
            @if (group.more) {
              <tr role="row">
                <td role="cell" colspan="5" class="more">
                  <button type="button" appLink class="show-all" (click)="showRest()">
                    {{ words.showAll }}
                  </button>
                </td>
              </tr>
            }
            @if (group.older; as older) {
              <tr role="row">
                <td role="cell" colspan="5" class="note">{{ older }}</td>
              </tr>
            }
          </tbody>
          @if (group.key === 'needs' && narrow() && strip()) {
            <tbody role="rowgroup" class="strip">
              <tr role="row">
                <td role="cell" colspan="5">
                  <app-coming-strip [narrow]="true" [coming]="read().coming!" />
                </td>
              </tr>
            </tbody>
          }
        }
      </table>
    </div>
  `,
  styles: `
    :host {
      display: block;
      /* The columns' text widths (prototype C); the header cells are content-box, so their padding adds to them (a calc of a percentage and a length would make a table column auto). */
      --col-status: 11rem;
      --col-issue: 32%;
      --col-plan: 8.5rem;
      --col-when: 7.5rem;
    }
    .desk-card {
      container: desk / inline-size;
      overflow: hidden;
    }
    table {
      inline-size: 100%;
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: 0;
    }
    thead th {
      box-sizing: content-box;
      padding: var(--space-10) var(--space-12);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text3);
      text-align: start;
      box-shadow: var(--divider-below);
    }
    thead th:first-child {
      padding-inline-start: var(--space-20);
    }
    thead th:last-child {
      padding-inline-end: var(--space-20);
    }
    .status {
      inline-size: var(--col-status);
    }
    .issue {
      inline-size: var(--col-issue);
    }
    .plan {
      inline-size: var(--col-plan);
    }
    thead .when {
      inline-size: var(--col-when);
      text-align: end;
    }
    .group th {
      padding: var(--space-20) var(--space-20) var(--space-6);
      text-align: start;
    }
    h2 {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-strong);
      color: var(--text);
    }
    .group.quiet h2 {
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text3);
    }
    .note,
    .more {
      padding: var(--space-6) var(--space-20) var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .strip td {
      padding: var(--space-16) var(--space-20) var(--space-8);
    }
    /* Narrower than C's sheet, Status and Issue give way so Where it stands keeps about 200 px. */
    @container desk (width < 1100px) {
      table {
        --col-status: 9rem;
        --col-issue: 28%;
      }
    }
    /* The plan's column folds to nothing rather than going: the group headings span five columns, and a missing one would come back empty after Last move. */
    @container desk (width < 1000px) {
      table {
        --col-status: 8rem;
      }
      thead .plan {
        inline-size: 0;
        padding-inline: 0;
        overflow: hidden;
        visibility: hidden;
      }
    }
    @container desk (width < 720px) {
      thead {
        display: none;
      }
      table,
      tbody,
      tbody > tr:not([data-for-you]),
      .group th,
      .note,
      .more,
      .strip td {
        display: block;
      }
      .group th,
      .note,
      .more,
      .strip td {
        padding-inline: var(--space-16);
      }
    }
  `,
})
export class ForYouDesk {
  readonly read = input.required<ForYou>();
  readonly me = input.required<string>();
  readonly peek = input<string | null>(null);
  /** Rows opened during the visit, with what the person did on each in the pane. */
  readonly touched = input<ReadonlyMap<string, string | null>>(new Map());
  /** What the person said with F on a row. */
  readonly said = input<ReadonlyMap<string, string>>(new Map());
  /** The status the pane last saved, by key: said in place. */
  readonly statusNow = input<ReadonlyMap<string, { name: string; color: string }>>(new Map());
  readonly showAll = input(false);
  /** A first look: an empty Needs you has no last look to speak of. */
  readonly firstLook = input(false);
  /** A phone: the strip stands under Needs you. */
  readonly narrow = input(false);
  readonly placeOf = input<(item: ForYouItem) => string | null>(() => null);
  readonly release = output<string>();
  readonly showAllNext = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly words = forYouWords;
  protected readonly work = computed(() => workOf(this.read()));
  protected readonly strip = computed(() => anyComing(this.read().coming));
  protected readonly groups = computed(() => {
    const read = this.read();
    const work = this.work();
    const showAll = this.showAll();
    const drawn = WORK_GROUPS.filter((key) => work[key].length > 0);
    const group = (
      key: DeskGroup,
      name: string,
      items: ForYouItem[],
      more: Partial<{ quiet: boolean; fadeFrom: number; more: boolean; older: string | null }> = {},
    ) => ({
      key,
      id: `wl-fy-${key}`,
      name,
      items,
      quiet: false,
      fadeFrom: Infinity,
      more: false,
      older: null as string | null,
      ...more,
    });
    return [
      // Needs you is always drawn; with no rows it says so.
      group('needs', forYouWords.needs, read.needs, {
        older: read.older.needs ? forYouWords.older : null,
      }),
      ...drawn.map((key) =>
        key === 'next'
          ? group(key, forYouWords.groups.next, nextDrawn(work.next, showAll), {
              fadeFrom: showAll ? FIRST_NEXT : Infinity,
              more: !showAll && work.next.length > FIRST_NEXT,
            })
          : group(key, forYouWords.groups[key], work[key], { quiet: key === 'done' }),
      ),
      ...(read.follow.length > 0
        ? [
            group('follow', forYouWords.follow, read.follow, {
              quiet: true,
              older: read.older.follow ? forYouWords.older : null,
            }),
          ]
        : []),
    ].map((each) =>
      // More of my work is in each project's Issues: said once, after the last work group drawn.
      read.older.work && each.key === drawn.at(-1)
        ? { ...each, older: forYouWords.olderWork }
        : each,
    );
  });

  /** Show all: the rest of Next arrive, and focus goes to the fifth row's link once drawn. */
  protected showRest(): void {
    const fifth = this.work().next[FIRST_NEXT]?.issue.key;
    this.showAllNext.emit();
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>(`tr[data-for-you="${fifth}"] a.title`)
          ?.focus(),
      { injector: this.injector },
    );
  }
}
