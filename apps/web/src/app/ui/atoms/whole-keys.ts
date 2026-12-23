import { Component, computed, input } from '@angular/core';
import { ISSUE_KEY } from '@wilco/contracts';

// The contracts' key, found inside words (its anchors dropped).
const KEY = new RegExp(`\\b${ISSUE_KEY.source.slice(1, -1)}\\b`, 'g');

/** `text` cut into runs, each issue key ("DSP-51") a run of its own. */
export function keyRuns(text: string): { text: string; key: boolean }[] {
  const runs: { text: string; key: boolean }[] = [];
  let at = 0;
  for (const match of text.matchAll(KEY)) {
    // Issue numbers stop at seven digits: a longer run a customer typed is no key, and may still break.
    if (match[0].length - match[0].indexOf('-') > 8) continue;
    if (match.index > at) runs.push({ text: text.slice(at, match.index), key: false });
    runs.push({ text: match[0], key: true });
    at = match.index + match[0].length;
  }
  if (at < text.length) runs.push({ text: text.slice(at), key: false });
  return runs;
}

/** Words that name issue keys, each key in a run that does not wrap, so a line never ends in "DSP-" with "51" under it (review d2 minor). The text is drawn as it is, its words still wrapping around the keys. */
@Component({
  selector: 'app-whole-keys',
  template: `@for (run of runs(); track $index) {
    @if (run.key) {
      <span class="key">{{ run.text }}</span>
    } @else {
      <ng-container>{{ run.text }}</ng-container>
    }
  }`,
  styles: `
    .key {
      white-space: nowrap;
    }
  `,
})
export class WholeKeys {
  readonly text = input.required<string>();
  protected readonly runs = computed(() => keyRuns(this.text()));
}
