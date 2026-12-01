import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import type { EpicRef, PersonRef } from '@wilco/contracts';
import { EpicTag } from './epic-tag';
import { Face } from './face';
import { Icon, type IconName } from './icon';
import { IssueKey, markedParts, type Marks } from './issue-key';
import { KeyCap } from './key-cap';
import { ProjectTile } from './project-tile';
import { StatusGlyph } from './status-glyph';

/** What a command row draws at its start, or beside its current value. A person without a face (nobody) is the person icon. */
export type CommandGlyph =
  | { kind: 'icon'; name: IconName }
  | { kind: 'status'; name: string; color: string }
  | { kind: 'person'; person: PersonRef | null; size: 16 | 20 }
  | { kind: 'project'; project: { id: string; key: string } }
  | { kind: 'epic'; epic: EpicRef };
export type CommandRowKind =
  'action' | 'issue' | 'project' | 'page' | 'option' | 'lookup' | 'loading' | 'more' | 'create';
/** One row of the command menu, as its owner localised it (design 2026-11-24, "The panel", the anatomy of each row kind). */
export interface CommandRowView {
  /** Unique in its panel, with no whitespace: it becomes part of the option's DOM id, which `aria-activedescendant` names. */
  id: string;
  kind: CommandRowKind;
  start: CommandGlyph;
  label: string;
  /** Matched ranges in `label`: underlined, never bold or coloured. */
  marks?: Marks;
  /** Matched ranges in `issueKey`, or in a project row's key (its `meta`). */
  keyMarks?: Marks;
  /** Issue and lookup rows: the key column. */
  issueKey?: string;
  /** An issue row's epic: its tag with the name hidden, after the key. */
  epic?: EpicRef;
  /** "in Dispatch", the transition's name, "Sprint 8". */
  sub?: string;
  /** The current value at the row's end. */
  value?: { glyph?: CommandGlyph; text: string };
  /** An issue of another project: that project's tile and name at the end. */
  otherProject?: { id: string; key: string; name: string };
  /** "Asks for a resolution", "Last day", "Opens Issues in Dispatch"; a project row's key, in the mono face. */
  meta?: string;
  /** Drawn with the sprint card's "working days left" words. */
  daysLeft?: number;
  keyCap?: 'C' | 'E' | 'L' | 'F' | 'X' | 'N';
  /** Visually hidden: "(C on this page)", "not allowed from Code review". */
  hidden?: string;
  chevron?: boolean;
  /** The word "Current". */
  current?: boolean;
  /** The project switcher's check for the current project, said "(current)". */
  checked?: boolean;
  locked?: boolean;
  /** The row waits for an answer: its meta ("Ending the sprint…") fades in after --delay-busy. */
  busy?: boolean;
}

/** One option of the command menu's list (design 2026-11-24, "The panel"): its host is the `option`, the panel gives it its id and says which one is selected; the panel's highlight is drawn under it. Presentational: clicks and pointer moves are the panel's. */
@Component({
  selector: 'app-command-row',
  imports: [EpicTag, Face, Icon, IssueKey, KeyCap, NgTemplateOutlet, ProjectTile, StatusGlyph],
  host: {
    role: 'option',
    tabindex: '-1',
    '[attr.aria-selected]': 'selected()',
    '[attr.aria-disabled]': "row().locked ? 'true' : null",
    '[attr.aria-busy]': "row().busy ? 'true' : null",
    '[class.quiet]': "row().kind === 'lookup' || row().kind === 'loading'",
  },
  template: `
    @let row = this.row();
    <ng-template #glyph let-glyph>
      @switch (glyph.kind) {
        @case ('icon') {
          <app-icon [name]="glyph.name" [size]="16" />
        }
        @case ('status') {
          <app-status-glyph [color]="glyph.color" />
        }
        @case ('person') {
          @if (glyph.person) {
            <app-face [person]="glyph.person" [size]="glyph.size" decorative />
          } @else {
            <app-icon name="person" [size]="16" />
          }
        }
        @case ('project') {
          <app-project-tile [project]="glyph.project" [size]="16" />
        }
        @case ('epic') {
          <app-epic-tag [epic]="glyph.epic" name="hidden" />
        }
      }
    </ng-template>
    <span class="start"
      ><ng-container *ngTemplateOutlet="glyph; context: { $implicit: row.start }"
    /></span>
    @if (row.issueKey) {
      <app-issue-key class="key" size="sm" [key]="row.issueKey" [marks]="row.keyMarks ?? []" />
    }
    <!-- An issue row keeps the tag's place, empty without an epic, so every title starts at one x. -->
    @if (row.issueKey) {
      <span class="epic">
        @if (row.epic; as epic) {
          <app-epic-tag [epic]="epic" name="hidden" />
        }
      </span>
    }
    <span class="label">
      @for (part of label(); track $index) {
        @if (part.marked) {
          <mark>{{ part.text }}</mark>
        } @else {
          <span>{{ part.text }}</span>
        }
      }
      @if (row.sub) {
        <span class="sub">&ngsp;{{ row.sub }}</span>
      }
    </span>
    <span class="end">
      @if (row.value; as value) {
        <span class="value">
          @if (value.glyph) {
            <ng-container *ngTemplateOutlet="glyph; context: { $implicit: value.glyph }" />
          }
          <span class="value-text">{{ value.text }}</span>
        </span>
      }
      @if (row.otherProject; as project) {
        <span class="value"
          ><app-project-tile [project]="project" [size]="16" /><span class="project-name">{{
            project.name
          }}</span></span
        >
      }
      @if (row.daysLeft !== undefined) {
        <span class="meta" [class.later]="row.busy" i18n>{row.daysLeft, plural,
          =0 {No working days left}
          =1 {1 working day left}
          other {{{ row.daysLeft }} working days left}
        }</span>
      } @else if (row.meta) {
        <span class="meta" [class.mono]="row.kind === 'project'" [class.later]="row.busy">
          @for (part of meta(); track $index) {
            @if (part.marked) {
              <mark>{{ part.text }}</mark>
            } @else {
              <span>{{ part.text }}</span>
            }
          }
        </span>
      }
      @if (row.current) {
        <span class="meta" i18n>Current</span>
      }
      @if (row.checked) {
        <app-icon name="check" [size]="14" /><span class="tw:sr-only" i18n>(current)</span>
      }
      @if (row.keyCap) {
        <app-key-cap class="cap" [key]="row.keyCap" />
      }
      @if (row.locked) {
        <app-icon name="lock" [size]="14" />
      }
      @if (row.chevron) {
        <app-icon name="chevron-right" [size]="14" />
      }
    </span>
    @if (row.hidden) {
      <span class="tw:sr-only">&ngsp;{{ row.hidden }}</span>
    }
  `,
  styles: `
    :host {
      --key-col: 58px;
      --forced-outline: 2px;
      --hidden-size: 1px;
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-10);
      block-size: var(--command-row);
      padding: 0 var(--space-20) 0 var(--space-10);
      border-radius: var(--radius-nav);
      color: var(--text);
      cursor: pointer;
    }
    .start {
      display: grid;
      flex: none;
      place-items: center;
      inline-size: var(--space-20);
      block-size: var(--space-20);
      color: var(--text3);
    }
    :host([aria-selected='true']) .start {
      color: var(--text);
    }
    .key,
    .epic {
      flex: none;
    }
    .epic {
      display: flex;
      inline-size: var(--control-tag);
    }
    .key {
      inline-size: var(--key-col);
    }
    .label {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-weight: var(--fw-medium);
    }
    .sub {
      font-weight: var(--fw-regular);
      color: var(--text3);
    }
    .end,
    .value {
      display: flex;
      flex: none;
      align-items: center;
      gap: var(--space-6);
    }
    /* A long current value gives way before the title does: it ends in an ellipsis past half the row. */
    .end {
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 50%;
    }
    .value {
      flex-shrink: 1;
      min-inline-size: 0;
    }
    .value-text,
    .project-name {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .end {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
      color: var(--text3);
    }
    .mono {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
    }
    mark {
      --mark-line: 1px;
      --mark-offset: 3px;
      background: none;
      color: inherit;
      text-decoration: underline var(--mark-line) var(--text);
      text-underline-offset: var(--mark-offset);
    }
    .later {
      animation: wl-fade-in var(--dur-base) var(--curve-out) var(--delay-busy) both;
    }
    :host([aria-disabled='true']) {
      color: var(--text3);
      cursor: default;
    }
    :host([aria-disabled='true']) .label,
    :host(.quiet) .label {
      font-weight: var(--fw-regular);
      color: var(--text3);
    }
    /* Narrow or touch: no key caps, and a current value keeps its glyph without its words on screen; screen readers still say them (the glyph is decorative). */
    @media (width < 640px), (pointer: coarse) {
      .cap {
        display: none;
      }
      .value-text {
        position: absolute;
        inline-size: var(--hidden-size);
        block-size: var(--hidden-size);
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
    @media (forced-colors: active) {
      :host([aria-selected='true']) {
        outline: var(--forced-outline) solid Highlight;
        outline-offset: calc(var(--forced-outline) * -1);
      }
      :host([aria-disabled='true']) {
        color: GrayText;
      }
    }
  `,
})
export class CommandRow {
  readonly row = input.required<CommandRowView>();
  readonly selected = input(false);
  protected readonly label = computed(() => markedParts(this.row().label, this.row().marks));
  protected readonly meta = computed(() =>
    markedParts(this.row().meta ?? '', this.row().kind === 'project' ? this.row().keyMarks : []),
  );
}
