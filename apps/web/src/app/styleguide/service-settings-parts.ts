import { Component, signal } from '@angular/core';
import { KindsEditor, type KindDraft } from '../settings/kinds-editor';
import { SolvedWhenPart } from '../settings/solved-when-part';
import { TargetsPart, type TargetsDraft } from '../settings/targets-part';
import { zoneOption } from '../settings/time-zones';
import type { IssueType, SolvedWhen } from '@wilco/contracts';

const AT = new Date('2026-12-17T10:00:00.000Z');
const ZONES = ['Europe/Warsaw', 'Europe/London', 'UTC'].map((zone) => zoneOption(zone, AT));
const type = (n: number, name: string, icon: string): IssueType => ({
  id: `019aa0c0-0000-7000-8000-0000000008${n}0`,
  name,
  icon,
  level: 'standard',
});
const bug = type(1, 'Bug', 'bug');
const task = type(2, 'Task', 'task');

/** Project › Settings › Customer Service's own parts (Customer Service prototype, screen 7): Response targets in working hours with the pace, around the clock read-only, and with a refused target; Tell the customer it is solved with its 10 minutes line, and read-only (solved-when-shipped design); the kinds of request, editable and read-only. Invented data only. */
@Component({
  selector: 'app-service-settings-parts',
  imports: [KindsEditor, SolvedWhenPart, TargetsPart],
  template: `
    <h3 i18n>Response targets: working hours, with the pace</h3>
    <app-targets-part
      [(draft)]="working"
      [pace]="{ firstReplyMinutes: 180, solveMinutes: 960, onTimeInTen: 9, dayMinutes: 480 }"
      [zones]="zones"
      [orgZone]="orgZone"
    />

    <h3 i18n>Response targets: around the clock, read-only, and a refused target</h3>
    <app-targets-part [(draft)]="clock" [zones]="zones" [orgZone]="orgZone" [readonly]="true" />
    <app-targets-part
      [(draft)]="refused"
      [zones]="zones"
      [orgZone]="orgZone"
      [errors]="{ first: tooLong }"
    />

    <h3 i18n>
      Tell the customer it is solved: a draft that moves off When its fix ships, and read-only
    </h3>
    <app-solved-when-part [(value)]="solvedWhen" [stored]="'ships'" [project]="project" />
    <app-solved-when-part
      [value]="'ships'"
      [stored]="'ships'"
      [project]="project"
      [readonly]="true"
      [name]="'solved-when-read'"
    />

    <h3 i18n>Kinds of request: editable and read-only</h3>
    <app-kinds-editor [(kinds)]="kinds" [types]="types" />
    <app-kinds-editor [(kinds)]="kinds" [types]="types" [readonly]="true" />
  `,
})
export class ServiceSettingsParts {
  protected readonly zones = ZONES;
  protected readonly orgZone = 'Europe/Warsaw';
  protected readonly types = [bug, task];
  protected readonly tooLong = $localize`A target is at most 30 days.`;
  protected readonly solvedWhen = signal<SolvedWhen>('done');
  protected readonly project = 'Dispatch';
  protected readonly working = signal<TargetsDraft>({
    first: '4',
    firstUnit: 'hours',
    solve: '2',
    solveUnit: 'days',
    count: 'work',
    days: [1, 2, 3, 4, 5],
    from: '09:00',
    to: '17:00',
    zone: '',
  });
  protected readonly clock = signal<TargetsDraft>({
    ...this.working(),
    first: '1',
    solve: '',
    count: 'clock',
  });
  protected readonly refused = signal<TargetsDraft>({
    ...this.working(),
    first: '40',
    firstUnit: 'days',
  });
  protected readonly kinds = signal<readonly KindDraft[]>([
    {
      label: $localize`Something does not work`,
      description: $localize`It worked before, or it should work and does not.`,
      typeId: bug.id,
    },
    { label: $localize`A question`, description: $localize`How to do something.`, typeId: task.id },
  ]);
}
