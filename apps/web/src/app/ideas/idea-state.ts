import { Component, input } from '@angular/core';
import { Face } from '../ui/atoms/face';
import { Health } from '../ui/atoms/health';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import type { StateView } from './idea-words';

/** The row's state zone, "Two zones" (ideas design, "The row"): line one, the health at one x down the whole list, then the share at a fixed x (the done-only bar, "37% done", "from 27% a week ago" wrapping under the bar when the zone is narrow); line two, who said the latest word and when, never cut, or "Raised by …" while there is none; line three, the sentence cut at two lines. Read-only: Update and its composer come with delivery 3. Nothing in it is filled but the dial and the thin bar. */
@Component({
  selector: 'app-idea-state',
  host: { class: 'state' },
  imports: [Face, Health, StatusGlyph],
  template: `
    @let view = state();
    @if (health() || delivery()) {
      <div class="line">
        @if (health()) {
          <span class="cell"><app-health [health]="view.mark" /></span>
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
    @if (update()) {
      <div class="line signed">
        @if (view.signer; as signer) {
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
      </div>
      @if (view.say; as say) {
        <p class="say" [class.bare]="say.bare">{{ say.text }}</p>
      }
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
    .say.bare {
      color: var(--text3);
    }
  `,
})
export class IdeaState {
  readonly state = input.required<StateView>();
  /** The view's columns that live in this zone: Health, Delivery and Latest update. */
  readonly health = input(true);
  readonly delivery = input(true);
  readonly update = input(true);
}
