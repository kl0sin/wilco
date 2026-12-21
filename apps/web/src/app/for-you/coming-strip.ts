import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ForYouComing } from '@wilco/contracts';
import {
  endsLine,
  forYouWords,
  releaseBig,
  releaseUnder,
  requestBig,
  sprintBig,
} from '../session/for-you-words';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { SprintMeter, daysBetween, daysLeft, formatDay } from '../ui/atoms/sprint-meter';
import { NOW } from '../ui/format/now';
import { VIEWER_ZONE, whenWords } from '../ui/format/request-time';

/**
 * What is coming for my open work (2026-12-21 For you home design, "The strip"): a `section` named "Coming" of facts about time on the sheet, sprints, then releases, then requests. A fact is a head (an icon, the name at 600, the project or the key), one big line in the display face, and a line or two under it. A release is due from the organisation's day (`coming.today`), so its "due" and "was due" agree with the sprint's meter. A request's clock and big line turn orange from its `soonAt` and the danger red once late. No card, rule, fill or shadow. `narrow` (a phone, where the strip stands under Needs you): two facts a line, a sprint on a whole line for its meter, the big line in the body face at 600. With no fact, nothing is drawn.
 */
@Component({
  selector: 'app-coming-strip',
  imports: [RouterLink, Icon, IssueKey, LinkDirective, SprintMeter],
  host: { '[class.narrow]': 'narrow()' },
  template: `
    @let all = facts();
    @if (all.any) {
      <section class="strip" [attr.aria-label]="words.coming">
        @for (sprint of all.sprints; track sprint.id) {
          <div class="fact sprint">
            <p class="head">
              <app-icon name="sprint" [size]="14" /><b>{{ sprint.name }}</b
              >&ngsp;{{ sprint.project }}
            </p>
            <p class="big">{{ sprint.big }}</p>
            <app-sprint-meter [start]="sprint.start" [end]="sprint.end" [today]="sprint.today" />
            <p class="under">{{ sprint.ends }}</p>
          </div>
        }
        @for (release of all.releases; track release.id) {
          <div class="fact release">
            <p class="head">
              <app-icon name="release" [size]="14" /><b>{{ release.name }}</b
              >&ngsp;{{ release.project }}
            </p>
            <p class="big">{{ release.big }}</p>
            <p class="under">{{ release.under }}</p>
            @if (release.mine.length) {
              <p class="under">
                {{ words.yoursNotDone }}
                @for (key of release.mine; track key) {
                  <a appLink [routerLink]="['/issues', key]" [attr.data-peek]="key"
                    ><app-issue-key size="xs" [key]="key" /></a
                  >{{ $last ? '' : ', ' }}
                }
                @if (release.more) {
                  {{ words.andOthers }}
                }
              </p>
            }
          </div>
        }
        @for (request of all.requests; track request.key) {
          <div class="fact request" [class.soon]="request.soon" [class.late]="request.late">
            <p class="head">
              <app-icon class="clock" name="clock" [size]="14" /><b>{{ request.company }}</b
              >&ngsp;<app-issue-key size="xs" [key]="request.key" />
            </p>
            <p class="big">{{ request.big }}</p>
            <p class="under">
              <a appLink [routerLink]="['/issues', request.key]" [attr.data-peek]="request.key">{{
                request.title
              }}</a>
            </p>
          </div>
        }
      </section>
    }
  `,
  styles: `
    :host {
      /* A fact's least width: the grid fills the sheet's width with as many as fit. */
      --fact-min: 15rem;
      display: block;
    }
    .strip {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(var(--fact-min), 1fr));
      gap: var(--space-20) var(--space-32);
    }
    .fact {
      display: grid;
      align-content: start;
      justify-items: start;
      gap: var(--space-4);
      min-inline-size: 0;
    }
    p {
      margin: 0;
    }
    .head,
    .under {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-8);
    }
    .head b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .big {
      font-family: var(--font-display);
      font-size: var(--fs-display-section);
      line-height: var(--lh-display-section);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      color: var(--text);
    }
    /* The meter's bars share the fact's width, as on a sprint card. */
    app-sprint-meter {
      --meter-bar-grow: 1;
      inline-size: 100%;
      margin-block: var(--space-2);
    }
    .under {
      max-inline-size: 36ch;
    }
    .under a {
      font-weight: var(--fw-semibold);
    }
    /* About to happen: the request's clock and its big line (large text, 3:1). Late: the danger red. */
    .soon .clock,
    .soon .big {
      color: var(--accent-mark);
    }
    .late .clock,
    .late .big {
      color: var(--danger-text);
    }
    :host(.narrow) .strip {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-16);
    }
    :host(.narrow) .big {
      font-family: var(--font-sans);
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-semibold);
      letter-spacing: 0;
    }
    /* Body-size orange would fall under 4.5:1: on a phone the clock alone says "soon". */
    :host(.narrow) .soon .big {
      color: var(--text);
    }
    :host(.narrow) .sprint {
      grid-column: 1 / -1;
    }
  `,
})
export class ComingStrip {
  readonly coming = input.required<ForYouComing>();
  /** A phone: the strip stands under Needs you, two facts a line. */
  readonly narrow = input(false);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly words = forYouWords;
  protected readonly facts = computed(() => {
    const coming = this.coming();
    const locale = this.locale;
    const now = this.now();
    const sprints = coming.sprints.map((sprint) => ({
      id: `${sprint.project.key}/${sprint.name}`,
      name: sprint.name,
      project: sprint.project.name,
      big: sprintBig(sprint, daysLeft(sprint.today, sprint.endDate)),
      start: sprint.startDate,
      end: sprint.endDate,
      today: sprint.today,
      ends: endsLine(formatDay(sprint.endDate, locale)),
    }));
    const releases = coming.releases.map((release) => {
      const day = formatDay(release.target, locale);
      const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
        new Date(`${release.target}T00:00:00Z`),
      );
      return {
        id: `${release.project.key}/${release.name}`,
        name: release.name,
        project: release.project.name,
        big: releaseBig(daysBetween(coming.today, release.target), weekday, day),
        under: releaseUnder(day, release.beforeSprint),
        mine: release.mine.map((ref) => ref.key),
        more: release.more,
      };
    });
    const requests = coming.requests.map((request) => {
      const clock = request.clock;
      const due = clock.kind === 'due' ? clock : null;
      const late = due !== null && Date.parse(due.at) <= now.getTime();
      return {
        key: request.key,
        title: request.title,
        company: request.company,
        big: due
          ? requestBig({
              target: due.target,
              when: whenWords(new Date(due.at), now, VIEWER_ZONE, locale),
              late,
            })
          : '',
        soon: due !== null && !late && Date.parse(due.soonAt) <= now.getTime(),
        late,
      };
    });
    return {
      sprints,
      releases,
      requests,
      any: sprints.length + releases.length + requests.length > 0,
    };
  });
}
