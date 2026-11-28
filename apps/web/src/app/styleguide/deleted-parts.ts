import { ApplicationRef, Component, computed, inject, signal } from '@angular/core';
import type { DeletedIssueItem, IssueType, PersonRef } from '@wilco/contracts';
import { DeletedRow } from '../settings/deleted-row';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { ReorderCard } from '../ui/atoms/reorder-card';
import { reducedMotion, reordering, withReorderMotion } from '../ui/atoms/reorder-motion';
import { NOW } from '../ui/format/now';
import { Banner } from '../ui/molecules/banner';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageState } from '../ui/molecules/page-state';

const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const person = (n: number, name: string): PersonRef => ({ id: id(n), name, image: null });
const ANNA = person(1, 'Anna K.');
const PIOTR = person(2, 'Piotr');
const BUG: IssueType = { id: id(202), name: 'Bug', icon: 'bug', level: 'standard' };
const TASK: IssueType = { id: id(201), name: 'Task', icon: 'task', level: 'standard' };
const EPIC: IssueType = { id: id(203), name: 'Epic', icon: 'epic', level: 'epic' };
/** The list's motion name: its own, so the sample's rows never share a name with the rows above while it slides. */
const LIST = 'deleted-sample';

/** Settings, Deleted issues (deleted issues plan task 2.7) in its states, drawn from the product's own parts (`DeletedRow`, deleted-list.css, `ui/`) with invented Dispatch issues, so the measured spec reads the same markup the section produces: the card with a restorable bug, an epic and one that cannot be restored, "Show more" in its foot; empty; loading (the failed state is the page state's own, sampled with the page states: a second alert on the styleguide page would be one too many); a row busy "Restoring…"; a row inert after an Undo; the deleted page's banner with Restore, under the archived banner without it, and not restorable; and a list whose Restore takes the row out through the reorder motion, as the section does. */
@Component({
  selector: 'app-deleted-parts',
  imports: [
    Banner,
    ButtonDirective,
    DeletedRow,
    EmptyState,
    Icon,
    LinkDirective,
    PageState,
    ReorderCard,
  ],
  template: `
    <h3 i18n>The card: restorable, an epic, cannot be restored; Show more in its foot</h3>
    <div class="wl-card card rows">
      <ul class="wl-list deleted-grid" role="list" aria-label="Deleted issues" i18n-aria-label>
        @for (item of three; track item.id) {
          <li appDeletedRow [item]="item" [now]="now"></li>
        }
      </ul>
      <div class="foot">
        <button type="button" appLink i18n>Show more</button>
      </div>
    </div>

    <h3 i18n>A row busy restoring, a row put back by an Undo and inert until its answer</h3>
    <div class="wl-card card states">
      <ul class="wl-list deleted-grid" role="list" aria-label="Deleted issues" i18n-aria-label>
        <li appDeletedRow class="busy" [item]="busyItem" [now]="now" [busy]="true"></li>
        <li appDeletedRow class="inert" [item]="justNow" [now]="now" [inert]="true"></li>
      </ul>
    </div>

    <h3 i18n>In an archived project: no Restore</h3>
    <div class="wl-card card archived">
      <ul class="wl-list deleted-grid" role="list" aria-label="Deleted issues" i18n-aria-label>
        @for (item of three; track item.id) {
          <li appDeletedRow [item]="item" [now]="now" [archived]="true"></li>
        }
      </ul>
    </div>

    <h3 i18n>Empty, as Fields' empty state</h3>
    <app-empty-state class="empty" lead="Nothing has been deleted in Dispatch." i18n-lead>
      <app-icon art name="archive" [size]="36" />
    </app-empty-state>

    <h3 i18n>Loading</h3>
    <app-page-state
      class="loading"
      kind="loading"
      message="Loading the deleted issues…"
      i18n-message
    >
      <div class="wl-card">
        <div class="wl-list deleted-grid">
          @for (width of waits; track $index) {
            <div class="wl-row wait">
              <span class="wl-skeleton sk-type"></span>
              <span class="wl-skeleton sk-key"></span>
              <span class="wl-skeleton sk-title" [style.--w]="width"></span>
              <span class="wl-skeleton sk-who"></span>
              <span class="wl-skeleton sk-time"></span>
            </div>
          }
        </div>
      </div>
    </app-page-state>

    <h3 i18n>The deleted page's banner: with Restore, the Unarchive button's look</h3>
    <app-banner class="deleted with-restore" [icon]="'archive'">
      <ng-container i18n
        >DSP-221 was deleted by Anna K. 2 hours ago. Only Admins see this page.</ng-container
      >
      <button action type="button" appButton="ink" data-restore i18n>Restore</button>
    </app-banner>
    <app-banner class="unarchive" [icon]="'archive'">
      <ng-container i18n>Dispatch is archived. It is read-only.</ng-container>
      <button action type="button" appButton="ink" i18n>Unarchive</button>
    </app-banner>

    <h3 i18n>In an archived project: the archived banner above, no Restore</h3>
    <app-banner class="archived-above" [icon]="'archive'">
      <ng-container i18n>Dispatch is archived. It is read-only.</ng-container>
    </app-banner>
    <app-banner class="deleted" [icon]="'archive'">
      <ng-container i18n
        >DSP-221 was deleted by Anna K. on 3 Nov. Only Admins see this page.</ng-container
      >
    </app-banner>

    <h3 i18n>Not restorable</h3>
    <app-banner class="deleted not-restorable" [icon]="'archive'">
      <ng-container i18n
        >DSP-97 was deleted by Anna K. on 3 Nov. Only Admins see this page. It cannot be restored:
        its status or type was retired after it was deleted.</ng-container
      >
    </app-banner>

    <h3 i18n>
      Restore takes the row out in the reorder motion: its picture fades, the rows under it and the
      card's edge slide
    </h3>
    <div
      class="wl-card card motion"
      appReorderCard
      [style.view-transition-name]="sliding() ? 'deleted-sample-card' : null"
    >
      <ul class="wl-list deleted-grid" role="list" aria-label="Deleted issues" i18n-aria-label>
        @for (item of moving(); track item.id) {
          <li
            appDeletedRow
            [item]="item"
            [now]="now"
            [style.view-transition-name]="sliding() ? 'row-sample-' + item.id : null"
            (restore)="take(item)"
          ></li>
        }
      </ul>
      <div class="foot" [style.view-transition-name]="sliding() ? 'deleted-sample-foot' : null">
        <button type="button" appLink class="reset" (click)="reset()" i18n>Put them back</button>
      </div>
    </div>
  `,
  styleUrls: ['../settings/deleted-list.css'],
  styles: `
    h3 {
      margin: var(--space-24) 0 var(--space-12);
    }
    app-banner + app-banner {
      margin-block-start: var(--space-20);
    }
  `,
})
export class DeletedParts {
  private readonly appRef = inject(ApplicationRef);
  protected readonly now = inject(NOW)();
  private readonly ago = (hours: number) =>
    new Date(this.now.getTime() - hours * 3_600_000).toISOString();
  protected readonly three: DeletedIssueItem[] = [
    this.item(221, 'Route screen forgets the route after a phone call', BUG, ANNA, this.ago(2)),
    this.item(180, 'Driver app works offline in tunnels and car parks', EPIC, PIOTR, this.ago(26)),
    {
      ...this.item(
        97,
        'Depot floor scanner times out',
        TASK,
        ANNA,
        new Date(2026, 10, 3, 9).toISOString(),
      ),
      restorable: false,
    },
  ];
  protected readonly busyItem = this.three[0]!;
  protected readonly justNow = {
    ...this.three[1]!,
    deleted: { at: this.now.toISOString(), by: ANNA },
  };
  protected readonly waits = ['46%', '58%', '38%', '52%'];
  protected readonly moving = signal<readonly DeletedIssueItem[]>(this.three);
  protected readonly sliding = computed(() => reordering().has(LIST));

  protected take(item: DeletedIssueItem): void {
    void withReorderMotion(
      () => this.moving.update((items) => items.filter((each) => each.id !== item.id)),
      this.appRef,
      reducedMotion(),
      [LIST],
    );
  }

  protected reset(): void {
    this.moving.set(this.three);
  }

  private item(
    n: number,
    title: string,
    type: IssueType,
    by: PersonRef,
    at: string,
  ): DeletedIssueItem {
    return {
      id: id(1000 + n),
      key: `DSP-${n}`,
      title,
      type,
      epicColor: type.level === 'epic' ? 'violet' : null,
      deleted: { at, by },
      restorable: true,
    };
  }
}
