import { Component, ElementRef, type AfterViewInit, inject, input, isDevMode } from '@angular/core';

/** The top of a page: an optional crumb, the page's only h1 (the target RouteFocus focuses after a navigation), an optional lead and the page's actions, which go under the heading below `narrow`, or wherever the heading would get narrower than `--page-header-heading-min` beside them. The heading is the `heading` input, or the page's own `h1` projected with the `heading` attribute (an editable title); exactly one of the two. The lead is the `lead` input or an element projected with the `lead` attribute (a live sentence). No motion of its own: it arrives with the page transition, and a second movement would stack on it (4.2). */
@Component({
  selector: 'app-page-header',
  template: `
    <div class="crumb"><ng-content select="[crumb]" /></div>
    <div class="row">
      <div class="text">
        @if (heading(); as heading) {
          <h1 class="wl-page-title">{{ heading }}</h1>
        }
        <ng-content select="[heading]" />
        <div class="wl-lead">
          @if (lead(); as lead) {
            <p>{{ lead }}</p>
          }
          <ng-content select="[lead]" />
        </div>
      </div>
      <div class="actions"><ng-content select="[actions]" /></div>
    </div>
  `,
  styles: `
    /* --page-header-space is public: a header inside a card that spaces its own children sets it to 0. --page-header-align is public too: the actions sit level with the heading's foot by default, and a page whose lead may grow under the heading puts them at its top (flex-start: the issue list, filters frame 10). --page-header-heading-min is public as well: the narrowest the heading may get beside the actions before they go under it (wide actions: the issue list's quick-add); by default 0, so the actions always stay beside it. */
    :host {
      display: block;
      margin-block-end: var(--page-header-space, var(--space-28));
    }
    .crumb {
      margin-block-end: var(--space-16);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: var(--page-header-align, flex-end);
      justify-content: space-between;
      gap: var(--space-24);
    }
    /* The heading takes the room the actions leave; it pushes them under it only below its minimum. */
    .text {
      flex-grow: 1;
      flex-basis: var(--page-header-heading-min, 0);
      min-inline-size: 0;
    }
    p {
      margin: 0;
    }
    /* The actions keep their own width and the heading takes the rest; only below narrow, where they always go under the heading and take its whole width, may they shrink (the quick-add's field). */
    .actions {
      display: flex;
      flex-wrap: wrap;
      flex-shrink: 0;
      gap: var(--space-8);
    }
    .crumb:empty,
    .wl-lead:empty,
    .actions:empty {
      display: none;
    }
    @media (width < 640px) {
      .row {
        gap: var(--space-16);
      }
      .text {
        flex-basis: 100%;
      }
      .actions {
        flex-grow: 1;
        flex-shrink: 1;
      }
    }
  `,
})
export class PageHeader implements AfterViewInit {
  readonly heading = input<string>();
  readonly lead = input<string>();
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
