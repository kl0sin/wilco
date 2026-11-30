import { Component, inject } from '@angular/core';
import { ForYouProbe } from '../session/for-you-probe';
import { ChangedMark } from '../ui/atoms/changed-mark';

/** For you's mark on the sidebar's row and the slim top line (For you design, "The mark on the sidebar's row"): the changed mark named "Something new for you" while the probe says so, never a number. The sidebar loads it with `@defer (on immediate)`, so the probe and the changed mark stay out of the initial bundle (plan invariant 8); the first ask waits for that chunk. */
@Component({
  selector: 'app-for-you-mark',
  imports: [ChangedMark],
  host: { style: 'display: contents' },
  template: `
    @if (isNew()) {
      <app-changed-mark size="line" [label]="label" />
    }
  `,
})
export class ForYouMark {
  protected readonly isNew = inject(ForYouProbe).isNew;
  protected readonly label = $localize`Something new for you`;
}
