import { Component, input, model } from '@angular/core';
import { Select, SelectOptionTemplate } from '../ui/molecules/select';
import { placeOf, rankZone, type ZoneOption } from './time-zones';

/** The organisation's time zone picker (org-settings prototype, variant B), the app's searchable select with every zone it is given: the trigger shows the place, its offset and the time there now (under 640 px the place alone); the list a row per zone, its city over why it is suggested, its region and long name, with its offset and time at the end. Typing finds a city, a region, a long name, an old spelling (Calcutta) or an offset such as +5:30, the best fit first. Put it inside an `app-form-field`, which names it. Feature-local: it knows zones. */
@Component({
  selector: 'app-zone-select',
  imports: [Select, SelectOptionTemplate],
  template: `
    <app-select
      [options]="zones()"
      [(value)]="value"
      searchable
      searchLabel="Find a city, a region or an offset"
      i18n-searchLabel
      [rank]="rank"
      [noMatch]="noMatch"
    >
      <ng-template
        appSelectOption
        [appSelectOptionOf]="zones()"
        let-option
        let-inTrigger="inTrigger"
      >
        @if (inTrigger) {
          <!-- Spaces between the parts: the trigger's name is checked against the words it shows. -->
          <span class="chosen">
            <span class="place">{{ place(option) }}</span>&ngsp;
            <span class="now">
              <span class="offset">{{ option.offset }}</span>&ngsp;
              <span class="time">{{ option.time }}</span>
            </span>
          </span>
        } @else {
          <span class="row"
            ><span class="where"
              ><span class="city">{{ option.city }}</span
              ><span class="detail">{{ detail(option) }}</span></span
            ><span class="offset">{{ option.offset }}</span
            ><span class="time">{{ option.time }}</span></span
          >
        }
      </ng-template>
    </app-select>
  `,
  styles: `
    :host {
      display: block;
    }
    app-select {
      --select-width: 100%;
    }
    /* The chosen zone in the trigger: its place, then its offset and the time there, quiet, at the end. */
    .chosen {
      display: flex;
      align-items: center;
      gap: var(--space-12);
      inline-size: 100%;
      min-inline-size: 0;
    }
    .place {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .now {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-variant-numeric: tabular-nums;
      color: var(--value-label-quiet, var(--text3));
    }
    .offset {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
      color: var(--value-label-quiet, var(--text2));
    }
    /* One zone in the list (drawn in the overlay, outside the host: its own tokens are set here). The chosen option is ink, and every quiet word takes its colour through --value-label-quiet. */
    .row {
      --zone-time-width: 64px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto var(--zone-time-width);
      align-items: center;
      column-gap: var(--space-10);
      inline-size: 100%;
    }
    .where {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
    }
    .city {
      font-weight: var(--fw-semibold);
    }
    .detail {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--value-label-quiet, var(--text3));
    }
    .row .time {
      text-align: end;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-variant-numeric: tabular-nums;
      color: var(--value-label-quiet, var(--text3));
    }
    @media (width < 640px) {
      .now,
      .row .time {
        display: none;
      }
      .row {
        grid-template-columns: minmax(0, 1fr) auto;
      }
    }
  `,
})
export class ZoneSelect {
  readonly zones = input.required<readonly ZoneOption[]>();
  readonly value = model.required<string>();

  protected readonly place = placeOf;
  protected readonly rank = rankZone;
  protected readonly noMatch = (query: string) =>
    $localize`No time zone matches “${query}:query:”. Try a city, such as Lisbon, or an offset, such as +5:30.`;

  /** The line under a zone's city: why it is suggested, its region, its long name ("Asia · Japan Standard Time"). */
  protected detail(zone: ZoneOption): string {
    return [zone.note, zone.region, zone.long].filter(Boolean).join(' · ');
  }
}
