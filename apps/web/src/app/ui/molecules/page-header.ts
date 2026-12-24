import {
  Component,
  Directive,
  ElementRef,
  type AfterViewInit,
  contentChild,
  inject,
  input,
  isDevMode,
} from '@angular/core';
import { Icon } from '../atoms/icon';
import { PAGE_HELP } from '../atoms/page-help';

/** Marks a saved view's page, projected before the title in its row (views design, "The page's head"); the header draws the slot only when one is there, so every other page keeps its markup. */
@Directive({ selector: '[appTitleCrumb]' })
export class TitleCrumb {}

/** The one page header of every page (design 2026-11-23, d-beacon-signal "Page header"): an optional crumb, then one line (a saved view's page as a `[appTitleCrumb]` before the title, in the same row) with the page's only h1 (the target RouteFocus focuses after a navigation, its size set by the page's width: 38/40 on a workspace page, 44/46 on a reading page), the context after a hairline (the lead: a sentence, the sprint with its meter), and the page's switch and primary action at the end; an optional second line for filters. The heading is the `heading` input, or the page's own `h1` projected with the `heading` attribute (an editable title); exactly one of the two. The lead is the `lead` input or an element projected with the `lead` attribute (a live sentence). Below 640 px, or where the line runs out, the context and the actions wrap under the title. No motion of its own: it arrives with the page transition (4.2). */
@Component({
  selector: 'app-page-header',
  imports: [Icon],
  template: `
    <div class="crumb"><ng-content select="[crumb]" /></div>
    <div class="row">
      <div class="text">
        @if (titleCrumb()) {
          <span class="title-crumb"><ng-content select="[appTitleCrumb]" /></span>
        }
        @if (heading(); as heading) {
          <h1 class="wl-page-title">{{ heading }}</h1>
        }
        <ng-content select="[heading]" />
        <div class="wl-lead context">
          @if (lead(); as lead) {
            <p>{{ lead }}</p>
          }
          <ng-content select="[lead]" />
        </div>
      </div>
      <div class="actions">
        <ng-content select="[actions]" />
        @if (help?.title(); as title) {
          <!-- The screen's help (help prototype, recommendation 8): the quietest control, last; a pane beside the page where it fits, else the help page. -->
          <button
            type="button"
            class="wl-icon-button help"
            aria-keyshortcuts="?"
            [attr.aria-expanded]="help?.expanded()"
            [attr.aria-label]="helpLabel(title)"
            (click)="help?.toggle($any($event.currentTarget))"
          >
            <app-icon name="help" [size]="16" /><span class="tip" aria-hidden="true"
              >{{ helpLabel(title) }}<kbd>?</kbd></span
            >
          </button>
        }
      </div>
    </div>
    <div class="filters"><ng-content select="[filters]" /></div>
  `,
  styles: `
    /* --page-header-space is public: a header inside a card that spaces its own children sets it to 0. --page-header-heading-min is public too: the narrowest the title and its context may get beside the actions before they go under it; by default 0. --page-header-text-overflow is public: a heading of controls next to the edge (the issue page's title and status) sets it to visible so their focus ring is not clipped; it has no context to clip. --page-header-actions-align is public: a heading of several lines (the issue page's key line, title and status row) sets it to flex-start, so the actions (its help) stand at its top, not centred on the block. --page-header-actions-offset is public: the block offset of the actions from there (the issue page centres its help on the 20 px key line). --page-header-context-grow is public: 1 lets the context take the rest of its line, so a context whose width is only what must show (the board's sprint, its goal taking what is left) goes under the title when that does not fit beside it; by default 0. */
    :host {
      --context-rule: 1px;
      display: block;
      margin-block-end: var(--page-header-space, var(--space-24));
    }
    .crumb {
      margin-block-end: var(--space-16);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12) var(--space-20);
      min-block-size: var(--control-xl);
    }
    /* Clips the context's hairline when the context wraps to a line of its own (the hairline sits in the gap before it, outside its box). */
    .text {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8) var(--space-40);
      overflow: var(--page-header-text-overflow, hidden);
      flex-grow: 1;
      flex-basis: var(--page-header-heading-min, 0);
      min-inline-size: 0;
    }
    /* The context: quiet, after a hairline, on the title's line. */
    .context {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12);
      flex: var(--page-header-context-grow, 0) 1 auto;
      min-inline-size: 0;
      margin: 0;
      position: relative;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    .context::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: calc(-1 * var(--space-20));
      inline-size: var(--context-rule);
      background: var(--hairline2);
    }
    p {
      margin: 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      align-self: var(--page-header-actions-align, auto);
      margin-block-start: var(--page-header-actions-offset, 0);
      flex-shrink: 0;
      gap: var(--space-8);
      margin-inline-start: auto;
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      margin-block-start: var(--space-12);
      padding-block-end: var(--space-12);
      box-shadow: var(--divider-below);
    }
    /* A saved view's page before its name, in the title's row (views design, "The page's head"), so the filter row does not move when a view opens: the body size in the second text colour, the title's baseline, 10 px before it. */
    .title-crumb {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-10);
      margin-inline-end: calc(var(--space-10) - var(--space-40));
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-medium);
      color: var(--text2);
      white-space: nowrap;
    }
    .text:has(> .title-crumb) {
      align-items: baseline;
    }
    /* With a view's crumb the title row stays one line, so the filter row does not move when a view opens: the context starts from nothing and takes the room the crumb and the title leave (so the title never shrinks for it), and its sentence ends in an ellipsis instead of wrapping under the title. Under 640 px the row wraps as before. */
    .text:has(> .title-crumb) {
      flex-wrap: nowrap;
    }
    .text:has(> .title-crumb) > .context {
      flex: 1 1 0;
      flex-wrap: nowrap;
    }
    .text:has(> .title-crumb) > .context > p {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    /* The help button's tooltip: its name and key under it, on hover and on keyboard focus. */
    .help {
      position: relative;
    }
    .tip {
      position: absolute;
      inset-block-start: calc(100% + var(--space-8));
      inset-inline-end: 0;
      z-index: var(--z-sticky);
      padding: var(--space-4) var(--space-8);
      border-radius: var(--radius-md);
      background: var(--ink);
      color: var(--on-ink);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity var(--dur-fast);
    }
    /* The sidebar's tooltip look (shell.css .wl-tip). */
    .tip kbd {
      margin-inline-start: var(--space-6);
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      font-weight: var(--fw-semibold);
      color: var(--toast-text2);
    }
    .help:hover .tip,
    .help:focus-visible .tip {
      opacity: 1;
    }
    .crumb:empty,
    .wl-lead:empty,
    .actions:empty,
    .filters:empty {
      display: none;
    }
    @media (width < 640px) {
      /* The title has its own line here: no minimum, so a reading title (28/32) starts at the row's top with or without a context, as every other title does. */
      .row {
        gap: var(--space-16);
        min-block-size: 0;
      }
      .text {
        flex-basis: 100%;
      }
      .context {
        flex-basis: 100%;
      }
      .text:has(> .title-crumb),
      .text:has(> .title-crumb) > .context {
        flex-wrap: wrap;
      }
      .text:has(> .title-crumb) > .context {
        flex-basis: 100%;
      }
      .text:has(> .title-crumb) > .context > p {
        white-space: normal;
      }
      .actions {
        flex-grow: 1;
        flex-shrink: 1;
        margin-inline-start: 0;
      }
      /* The help stays on the title's line, at its end (help prototype, releases-390). */
      .row:has(.help) {
        position: relative;
      }
      .row:has(.help) .text {
        padding-inline-end: var(--space-36);
      }
      .actions:has(> .help:only-child) {
        display: contents;
      }
      .help {
        position: absolute;
        inset-block-start: var(--page-header-actions-offset, 0);
        inset-inline-end: 0;
      }
    }
    /* The same narrow look in a preview, by its frame's width, and in the page's column beside the docked help, which is a frame too (shell.css): the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      /* The title has its own line here: no minimum, so a reading title (28/32) starts at the row's top with or without a context, as every other title does. */
      .row {
        gap: var(--space-16);
        min-block-size: 0;
      }
      .text {
        flex-basis: 100%;
      }
      .context {
        flex-basis: 100%;
      }
      .text:has(> .title-crumb),
      .text:has(> .title-crumb) > .context {
        flex-wrap: wrap;
      }
      .text:has(> .title-crumb) > .context {
        flex-basis: 100%;
      }
      .text:has(> .title-crumb) > .context > p {
        white-space: normal;
      }
      .actions {
        flex-grow: 1;
        flex-shrink: 1;
        margin-inline-start: 0;
      }
      /* The help stays on the title's line, at its end (help prototype, releases-390). */
      .row:has(.help) {
        position: relative;
      }
      .row:has(.help) .text {
        padding-inline-end: var(--space-36);
      }
      .actions:has(> .help:only-child) {
        display: contents;
      }
      .help {
        position: absolute;
        inset-block-start: var(--page-header-actions-offset, 0);
        inset-inline-end: 0;
      }
    }
  `,
})
export class PageHeader implements AfterViewInit {
  readonly heading = input<string>();
  protected readonly help = inject(PAGE_HELP, { optional: true });
  protected helpLabel(title: string): string {
    return $localize`Help: ${title}:title:`;
  }
  readonly lead = input<string>();
  protected readonly titleCrumb = contentChild(TitleCrumb);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  ngAfterViewInit(): void {
    if (!isDevMode()) return;
    const headings =
      (this.heading() ? 1 : 0) + this.host.querySelectorAll('.text > [heading]').length;
    if (headings !== 1)
      throw new Error(
        `app-page-header needs exactly one heading: the heading input or one [heading] element (found ${headings}).`,
      );
  }
}
