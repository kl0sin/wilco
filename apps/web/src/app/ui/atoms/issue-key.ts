import { Component, computed, input } from '@angular/core';

/** Matched ranges `[start, end)` in a text, underlined where they are drawn (the command menu's matched letters). */
export type Marks = readonly (readonly [number, number])[];

/** `text` from `offset` cut into runs that are marked or not, by `marks` given against the whole text; no marks is one plain run. */
export function markedParts(
  text: string,
  marks: Marks = [],
  offset = 0,
): { text: string; marked: boolean }[] {
  const parts: { text: string; marked: boolean }[] = [];
  let at = 0;
  for (const [start, end] of marks) {
    const from = Math.max(start - offset, at);
    const to = Math.min(end - offset, text.length);
    if (to <= from) continue;
    if (from > at) parts.push({ text: text.slice(at, from), marked: false });
    parts.push({ text: text.slice(from, to), marked: true });
    at = to;
  }
  if (at < text.length) parts.push({ text: text.slice(at), marked: false });
  return parts;
}

/** `xs` 11 px (keys on cards and lists, as before), `sm` 12 px (Gen 2), `md` 13 px (key preview). */
export type IssueKeySize = 'xs' | 'sm' | 'md';

/** An issue key in one run, so it reads as "FLT-449": the prefix quiet, the number strong (Gen 2, docs/design/design-system.md 2.6). A part that quiets a whole key (the link picker's refused result) sets the public `--issue-key-number`. */
@Component({
  selector: 'app-issue-key',
  host: { '[attr.data-size]': 'size()' },
  template: `<span class="prefix">
      @for (part of prefixParts(); track $index) {
        @if (part.marked) {
          <mark>{{ part.text }}</mark>
        } @else {
          <span>{{ part.text }}</span>
        }
      }</span
    ><b>
      @for (part of numberParts(); track $index) {
        @if (part.marked) {
          <mark>{{ part.text }}</mark>
        } @else {
          <span>{{ part.text }}</span>
        }
      }
    </b>`,
  styles: `
    :host {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-variant-numeric: tabular-nums;
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
    }
    :host([data-size='sm']) {
      font-size: var(--fs-mono-sm);
      line-height: var(--lh-mono-sm);
    }
    :host([data-size='md']) {
      font-size: var(--fs-mono-md);
      line-height: var(--lh-mono-md);
    }
    .prefix {
      color: var(--text3);
    }
    b {
      font-weight: var(--fw-bold);
      color: var(--issue-key-number, var(--text));
    }
    mark {
      --mark-line: 1px;
      --mark-offset: 3px;
      background: none;
      color: inherit;
      text-decoration: underline var(--mark-line) var(--text);
      text-underline-offset: var(--mark-offset);
    }
  `,
})
export class IssueKey {
  readonly key = input.required<string>();
  readonly size = input<IssueKeySize>('xs');
  /** Matched letters, underlined, as ranges of the whole key. */
  readonly marks = input<Marks>([]);
  private readonly cut = computed(() => this.key().lastIndexOf('-') + 1);
  protected readonly prefixParts = computed(() =>
    markedParts(this.key().slice(0, this.cut()), this.marks()),
  );
  protected readonly numberParts = computed(() =>
    markedParts(this.key().slice(this.cut()), this.marks(), this.cut()),
  );
}
