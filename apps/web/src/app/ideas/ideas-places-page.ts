import { Component, PendingTasks, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { type IdeasPlaces, ideasPlacesSchema } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { IdeasStart, ideasPlaces } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { LinkDirective } from '../ui/atoms/link';
import { Retry } from '../ui/atoms/retry';
import { LastChangePipe } from '../ui/format/last-change';
import { Page } from '../ui/layout/page';
import { ListRow } from '../ui/molecules/list-row';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';

/** A place as the page draws it: from the session at once, its newest update once `GET /ideas/places` answers (undefined until then). */
interface Place {
  key: string;
  parentKey: string | null;
  name: string;
  latest?: IdeasPlaces['places'][number]['latest'];
}

/**
 * Workspace › Ideas with two places or more (Ideas per project design, "Workspace › Ideas"; `/ideas`, chosen by `placesFirst` before anything draws): the heading, the lead, one list row per place (`appListRow`, its name the link stretched over the row, described by who reads it and its newest update), then, at the foot, a line for each project the person may start Ideas for. The rows come from the session with the page, so nothing moves when the answer lands: only the update's line, held by a placeholder of its height, fills in, and the start lines come after the list. No count anywhere. Its own route chunk.
 */
@Component({
  selector: 'app-ideas-places-page',
  imports: [RouterLink, Page, PageHeader, PageState, ListRow, LinkDirective, LastChangePipe],
  template: `
    <app-page>
      <app-page-header
        heading="Ideas"
        i18n-heading
        lead="Every place where ideas are weighed that you can read."
        i18n-lead
      />
      <ul class="wl-list">
        @for (place of places(); track place.key) {
          <li class="wl-row place">
            <a
              appListRow
              class="name"
              [details]="base + place.key + '-readers ' + base + place.key + '-latest'"
              [routerLink]="['/projects', place.parentKey ?? place.key, 'ideas']"
              >{{ title(place) }}</a
            >
            <span class="line" [id]="base + place.key + '-readers'">{{ readers(place) }}</span>
            <span class="line quiet" [id]="base + place.key + '-latest'">
              @if (place.latest; as latest) {
                <ng-container i18n
                  >Latest update by {{ latest.by.name }},
                  <time [attr.datetime]="latest.at">{{
                    latest.at | lastChange
                  }}</time>.</ng-container
                >
              } @else if (place.latest === null) {
                <ng-container i18n>No updates yet.</ng-container>
              } @else if (!failed()) {
                <span class="wl-skeleton" aria-hidden="true"></span>
              }
            </span>
          </li>
        }
      </ul>
      @if (failed()) {
        <app-page-state
          kind="failed"
          message="What the places hold could not be read."
          i18n-message
          [level]="2"
          [busy]="retry.busy()"
          (retry)="tryAgain()"
        />
      } @else if (startable().length > 0) {
        <div class="start">
          @for (project of startable(); track project.key) {
            <p>
              <ng-container i18n
                >{{ project.name }} has no Ideas.
                <button
                  type="button"
                  appLink
                  [attr.aria-busy]="starting() === project.key ? 'true' : null"
                  (click)="start(project)"
                >
                  Start them
                </button></ng-container
              >
            </p>
            @if (refused()?.key === project.key) {
              <p class="refusal" role="alert">{{ refused()?.words }}</p>
            }
          }
        </div>
      }
    </app-page>
  `,
  styles: `
    .place {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      padding: var(--space-16) var(--space-24);
    }
    .name {
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
      overflow-wrap: anywhere;
    }
    .line {
      color: var(--text2);
    }
    .quiet {
      color: var(--text3);
    }
    .wl-skeleton {
      display: block;
      inline-size: 40%;
      block-size: 1lh;
    }
    .start {
      margin-block-start: var(--space-24);
      color: var(--text2);
      animation: wl-fade-in var(--dur-base) var(--curve-out) both;
    }
    .start p {
      margin: 0;
      padding-block: var(--space-8);
    }
    .refusal {
      color: var(--danger-text);
    }
    @media (width < 640px) {
      .wl-list {
        margin-inline: calc(-1 * var(--gutter-narrow));
        border-radius: 0;
      }
      .place {
        padding-inline: var(--gutter-narrow);
      }
    }
  `,
})
export class IdeasPlacesPage {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly starter = inject(IdeasStart);
  protected readonly base = 'wl-ideas-place-';
  private readonly answer = signal<IdeasPlaces | null>(null);
  protected readonly failed = signal(false);
  protected readonly retry = new Retry();
  /** The places: the answer's once there, else the session's (the organisation's whenever read, a project's while live), so the rows come with the page. */
  protected readonly places = computed<readonly Place[]>(
    () =>
      this.answer()?.places ??
      ideasPlaces(this.session).filter((place) => place.parentKey === null || !place.archived),
  );
  protected readonly startable = computed(() => this.answer()?.startable ?? []);
  protected readonly starting = signal<string | null>(null);
  protected readonly refused = signal<{ key: string; words: string } | null>(null);

  constructor() {
    void this.load();
  }

  protected title(place: Place): string {
    return place.parentKey === null
      ? $localize`The organisation's ideas`
      : $localize`${place.name}:project:'s ideas`;
  }

  protected readers(place: Place): string {
    return place.parentKey === null
      ? $localize`Everyone in the organisation reads them.`
      : $localize`Everyone who reads ${place.name}:project: reads them.`;
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.load());
  }

  /** The project's Ideas started (`IdeasStart`): its page opens with the caret in the adder; a refusal is said under its line. */
  protected async start(project: { key: string; name: string }): Promise<void> {
    if (this.starting() !== null) return;
    this.starting.set(project.key);
    this.refused.set(null);
    const words = await this.starter.start(project);
    this.starting.set(null);
    if (words !== null) this.refused.set({ key: project.key, words });
  }

  private load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const result = await this.api.get('/ideas/places', ideasPlacesSchema);
      this.failed.set(!result.ok);
      if (result.ok) this.answer.set(result.data);
    });
  }
}
