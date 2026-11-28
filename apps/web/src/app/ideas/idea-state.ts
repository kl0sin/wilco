import { Component, computed, effect, input, output, signal } from '@angular/core';
import type { IdeaHealth } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { Health } from '../ui/atoms/health';
import { KeyCap } from '../ui/atoms/key-cap';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import type { StateView } from './idea-words';
import { UpdateComposer, type UpdateDraft } from './update-composer';

/** The row's state zone, "Two zones" (ideas design, "The row"): line one, the health at one x down the whole list, then the share at a fixed x (the done-only bar, "37% done", "from 27% a week ago" wrapping under the bar when the zone is narrow); line two, who said the latest word and when, never cut, or "Raised by …" while there is none, and for a person who may post, Update at the zone's right edge (the speech mark and the word, always drawn, a 44 px hit area by padding below 640, its U key cap shown while the row has focus); line three, the sentence cut at two lines, or while `composing` the composer in its place, under the line holding Update, so nothing above it moves. For a person who may post, the health opens the composer too (a pointer's habit: out of the tab order, Update is the one stop). Nothing in it is filled but the dial and the thin bar. */
@Component({
  selector: 'app-idea-state',
  host: { class: 'state' },
  imports: [Face, Health, KeyCap, StatusGlyph, UpdateComposer],
  template: `
    @let view = state();
    @if (health() || delivery()) {
      <div class="line">
        @if (health()) {
          <span class="cell">
            @if (mayPost()) {
              <button type="button" class="health" tabindex="-1" (click)="asked.emit()">
                <app-health [health]="view.mark" />
              </button>
            } @else {
              <app-health [health]="view.mark" />
            }
          </span>
        }
        @if (delivery() && view.share; as share) {
          <span class="share">
            @switch (share.kind) {
              @case ('bar') {
                <span class="bar" aria-hidden="true"
                  ><i class="done" [style.inline-size.%]="share.done"></i
                ></span>
                <span class="pct">{{ share.text }}</span>
                @if (share.from; as from) {
                  <span class="from" [title]="from.title">{{ from.text }}</span>
                }
              }
              @case ('delivered') {
                <span class="delivered"><app-status-glyph color="st-done" />{{ share.text }}</span>
              }
              @default {
                <span class="quiet">{{ share.text }}</span>
              }
            }
          </span>
        }
      </div>
    }
    @if (update() || mayPost()) {
      <div class="line signed">
        @if (!update()) {
          <span></span>
        } @else if (view.signer; as signer) {
          <span class="signature">
            <app-face [person]="signer.person" [size]="16" decorative />
            <span class="who">{{ signer.person.name }}</span>
            <span class="day">{{ signer.day }}</span>
            @if (signer.edited) {
              <span class="edited" i18n>edited</span>
            }
          </span>
        } @else if (view.raised) {
          <span class="signature raised">{{ view.raised }}</span>
        }
        @if (mayPost()) {
          <button
            type="button"
            class="update"
            tabindex="-1"
            [attr.aria-expanded]="composing()"
            [attr.aria-keyshortcuts]="'U'"
            (click)="asked.emit()"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M3 4.2A1.7 1.7 0 0 1 4.7 2.5h6.6A1.7 1.7 0 0 1 13 4.2v4.6a1.7 1.7 0 0 1-1.7 1.7H7.4L4.6 13v-2.5A1.7 1.7 0 0 1 3 8.8zM6 6.5h4"
              /></svg
            ><span aria-hidden="true" i18n>Update</span
            ><span class="tw:sr-only">{{ postName() }}</span
            ><app-key-cap class="u-cap" [key]="'U'" />
          </button>
        }
      </div>
      <div class="tail">
        @if (composing()) {
          <app-update-composer
            animate.leave="leaving"
            [subject]="subject()"
            [current]="current()"
            [busy]="busy()"
            [refusal]="refusal()"
            [draft]="draft()"
            [takesFocus]="takesFocus()"
            (posted)="posted.emit($event)"
            (cancelled)="cancelled.emit()"
          />
        } @else if (update() && view.say; as say) {
          <p class="say" [class.bare]="say.bare" [animate.enter]="sayEnter()">{{ say.text }}</p>
        }
      </div>
    }
  `,
  styles: `
    /* The prototype's take 1 (.r1 .state): the health in a 124 px cell, 14 px to the share; two 28 px lines; the sentence 13/19. */
    :host {
      --health-cell: calc(var(--space-20) * 6 + var(--space-4));
      --share-bar: calc(var(--space-32) * 2);
      --bar-thickness: var(--space-4);
      --bar-radius: 3px;
      --state-line: var(--control-sm);
      --signed-shift: 1px;
      --say-line: 19px;
      --quiet-size: calc((var(--fs-caption) + var(--fs-small)) / 2);
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
    }
    .line {
      display: flex;
      align-items: center;
      gap: var(--space-14);
      min-block-size: var(--state-line);
      min-inline-size: 0;
    }
    .cell {
      display: flex;
      flex: none;
      align-items: center;
      inline-size: var(--health-cell);
      min-inline-size: 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    /* The share wraps "from …" under the bar when the zone is narrow, never past its edge. */
    .share {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      align-items: center;
      column-gap: var(--space-10);
      min-inline-size: 0;
      font-size: var(--quiet-size);
      line-height: var(--lh-body);
      white-space: nowrap;
    }
    .bar {
      display: flex;
      flex: none;
      inline-size: var(--share-bar);
      block-size: var(--bar-thickness);
      border-radius: var(--bar-radius);
      background: var(--strip-track);
      overflow: hidden;
    }
    .done {
      display: block;
      background: var(--st-done);
    }
    .pct {
      color: var(--text2);
      font-variant-numeric: tabular-nums;
    }
    .from {
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    .delivered {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--space-14) / 2);
      color: var(--text2);
    }
    .quiet {
      color: var(--text3);
    }
    .signed {
      gap: var(--space-10);
      margin-block-start: var(--signed-shift);
    }
    /* The signature is never cut. */
    .signature {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--space-14) / 2);
      font-size: var(--quiet-size);
      line-height: var(--lh-small);
      color: var(--text3);
      white-space: nowrap;
    }
    .who {
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .say {
      display: -webkit-box;
      margin: 0;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      font-size: var(--fs-small);
      line-height: var(--say-line);
      color: var(--text2);
      text-wrap: pretty;
      white-space: pre-line;
    }
    /* The composer closing and the sentence coming back are one movement with the rows' slide: the composer leaves the flow at once, so the rows slide up over it, and fades out where it stood, clipped at its row's edge (the row's :has rule); the sentence fades in once it has gone, so two lines of words are never drawn on each other. */
    .tail {
      position: relative;
    }
    .leaving {
      position: absolute;
      inset: 0 0 auto;
      pointer-events: none;
      animation: wl-fade-out var(--dur-fast) var(--curve-out) both;
    }
    .say-in {
      animation: wl-fade-in var(--dur-base) var(--curve-out) var(--dur-fast) both;
    }
    .say.bare {
      color: var(--text3);
    }
    /* The prototype's .hbtn and .ub: the health a quiet button as wide as its word; Update 28 high, its padding pulled back so its word ends at the zone's edge. */
    .health,
    .update {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--state-line);
      padding: 0 var(--space-6);
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
      transition: var(--transition-colors);
    }
    .health {
      max-inline-size: calc(100% + 2 * var(--space-6));
      margin-inline: calc(-1 * var(--space-6));
    }
    .update {
      position: relative;
      flex: none;
      gap: var(--space-6);
      margin-inline: auto calc(-1 * var(--space-8));
      padding-inline: var(--space-8);
      font-size: var(--quiet-size);
      font-weight: calc((var(--fw-medium) + var(--fw-semibold)) / 2);
      color: var(--text2);
      white-space: nowrap;
    }
    .update svg {
      inline-size: var(--space-14);
      block-size: var(--space-14);
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .health:hover,
    .update:hover,
    .update[aria-expanded='true'] {
      background: var(--hover);
      color: var(--text);
    }
    /* --chip-warn holds 4.5:1 on the card but 4.2:1 on the row's hover: a hovered row deepens At risk toward --text, the same amber. */
    :host-context(app-idea-row:hover) .cell app-health[data-health='at_risk'] {
      color: color-mix(in srgb, var(--chip-warn), var(--text) 15%);
    }
    .u-cap {
      visibility: hidden;
    }
    :host-context(app-idea-row:focus-within) .u-cap {
      visibility: visible;
    }
    @media (width < 640px), (hover: none) {
      .u-cap {
        display: none;
      }
    }
    @media (width < 640px) {
      .update::after {
        content: '';
        position: absolute;
        inset: calc(-1 * var(--space-8)) calc(-1 * var(--space-4));
      }
    }
  `,
})
export class IdeaState {
  readonly state = input.required<StateView>();
  /** The view's columns that live in this zone: Health, Delivery and Latest update. */
  readonly health = input(true);
  readonly delivery = input(true);
  readonly update = input(true);
  /** The person may post an update here: Update and the health open the composer. */
  readonly mayPost = input(false);
  readonly composing = input(false);
  /** The idea's title, for Update's and the field's names. */
  readonly subject = input('');
  /** The idea's health now, picked when the composer opens. */
  readonly current = input<IdeaHealth | null>(null);
  readonly busy = input(false);
  readonly refusal = input<string | null>(null);
  /** A draft the composer starts from (the styleguide's sample). */
  readonly draft = input<UpdateDraft | null>(null);
  /** The composer takes the caret when it opens; false for the styleguide's samples. */
  readonly takesFocus = input(true);
  /** Update or the health: open (or close) the composer. */
  readonly asked = output<void>();
  readonly posted = output<UpdateDraft>();
  readonly cancelled = output<void>();
  /** A composer has opened on this row: from then on the sentence fades in when it comes back, never when the list first draws. */
  private readonly opened = signal(false);
  protected readonly sayEnter = computed(() => (this.opened() ? 'say-in' : ''));

  constructor() {
    effect(() => {
      if (this.composing()) this.opened.set(true);
    });
  }
  protected readonly postName = computed(
    () => $localize`Post an update on ${this.subject()}:title:`,
  );
}
