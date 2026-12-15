import {
  Component,
  LOCALE_ID,
  booleanAttribute,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import type { Status } from '@wilco/contracts';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { Icon } from '../ui/atoms/icon';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { Disclosure } from '../ui/molecules/disclosure';
import { halves } from '../ui/molecules/halves';
import { withSources, type Sources, type WorkflowDraft } from './workflow-draft';

/** The workflow per target status (settings-workflow frames 01 to 03, 09 to 12; plan M7 decision 11; design system 5.5 Transition list, as amended: per target, not per source): in a list card, each status a disclosure "Can reach ◎ In QA from", closed with its summary ("From any status", "From In progress, Code review", "From nothing"), which also describes it, and the warning "Nothing moves into Ready for QA." where nothing does. Open, a fieldset of the same name: "Any status" (the sources hidden) or every other status as a checkbox; unchecking "Any status" starts from every other status checked, the same moves made explicit. A status is never its own source. The draft binds both ways. Disabled: each status with its sources as text, and the warning. The targets stand in two fixed columns from 844 px of sheet, in order down the first, then the second (`.wl-pair`, settings-width option 3). */
@Component({
  selector: 'app-transition-list',
  imports: [CheckboxDirective, Disclosure, Icon, StatusGlyph],
  template: `
    <div class="wl-list wl-pair" role="list" aria-label="Workflow" i18n-aria-label>
      @for (half of halves(statuses()); track $index) {
        <ul role="none">
          @for (status of half; track status.id) {
            @let sources = draft().get(status.id) ?? none;
            <li class="wl-row" role="listitem">
              @if (disabled()) {
                <p class="target">
                  <span class="glyph"><app-status-glyph [color]="status.color" /></span
                  ><b>{{ status.name }}</b>
                </p>
                &ngsp;
                <div class="summary">
                  <p>{{ summary(sources) }}</p>
                  @if (sources !== 'any' && !sources.size) {
                    &ngsp;
                    <p class="warning"><app-icon name="warning" />{{ warning(status) }}</p>
                  }
                </div>
              } @else {
                <app-disclosure
                  [heading]="heading(status)"
                  described
                  [open]="opened().has(status.id)"
                  (openChange)="show(status.id, $event)"
                >
                  <span toggleText class="target" i18n
                    >Can reach <app-status-glyph [color]="status.color" />{{
                      status.name
                    }}
                    from</span
                  >
                  <div summary class="summary">
                    <p>{{ summary(sources) }}</p>
                    @if (sources !== 'any' && !sources.size) {
                      &ngsp;
                      <p class="warning"><app-icon name="warning" />{{ warning(status) }}</p>
                    }
                  </div>
                  <fieldset>
                    <legend class="tw:sr-only">{{ heading(status) }}</legend>
                    <label class="choice">
                      <input
                        type="checkbox"
                        appCheckbox
                        [checked]="sources === 'any'"
                        (change)="any(status, $any($event.target).checked)"
                      />
                      <span i18n>Any status</span>
                    </label>
                    @if (sources !== 'any') {
                      <div class="sources">
                        @for (source of statuses(); track source.id) {
                          @if (source.id !== status.id) {
                            <label class="choice">
                              <input
                                type="checkbox"
                                appCheckbox
                                [checked]="sources.has(source.id)"
                                (change)="
                                  toggle(status, sources, source.id, $any($event.target).checked)
                                "
                              />
                              <app-status-glyph [color]="source.color" /><span class="name">{{
                                source.name
                              }}</span>
                            </label>
                          }
                        }
                      </div>
                      @if (!sources.size) {
                        &ngsp;
                        <p class="warning"><app-icon name="warning" />{{ warning(status) }}</p>
                      }
                    }
                  </fieldset>
                </app-disclosure>
              }
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    :host {
      --transition-source-min: 200px;
      display: block;
    }
    li {
      padding: var(--space-16) var(--space-24);
    }
    p {
      margin: 0;
    }
    .target {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6);
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    /* Read-only: the glyph stays beside the name's first line and the name wraps beside it. */
    p.target {
      flex-wrap: nowrap;
      align-items: flex-start;
      font-weight: var(--fw-semibold);
    }
    p.target b {
      min-inline-size: 0;
    }
    .glyph {
      display: flex;
      flex: none;
      align-items: center;
      block-size: var(--lh-body);
    }
    .summary {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      margin-block-start: var(--space-2);
      padding-inline-start: var(--space-24);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .warning {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-medium);
      color: var(--chip-warn);
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .choice {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--space-24);
      min-inline-size: 0;
      cursor: pointer;
    }
    .name {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .sources {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(var(--transition-source-min), 1fr));
      gap: var(--space-8) var(--space-24);
      padding-inline-start: var(--space-24);
    }
    @media (width < 640px) {
      li {
        padding: var(--space-14) var(--space-16);
      }
      .sources {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class TransitionList {
  readonly statuses = input.required<readonly Status[]>();
  readonly draft = model.required<WorkflowDraft>();
  readonly disabled = input(false, { transform: booleanAttribute });

  protected readonly none: Sources = new Set<string>();
  protected readonly halves = halves;
  /** "In progress, Code review" with the page language's separators. */
  private readonly list = new Intl.ListFormat(inject(LOCALE_ID), { style: 'short', type: 'unit' });
  /** The targets open, by id; kept across reloads. */
  protected readonly opened = signal<ReadonlySet<string>>(new Set());

  protected heading(status: Status): string {
    return $localize`Can reach ${status.name}:name: from`;
  }

  protected warning(status: Status): string {
    return $localize`Nothing moves into ${status.name}:name:.`;
  }

  protected summary(sources: Sources): string {
    if (sources === 'any') return $localize`From any status`;
    const names = this.statuses()
      .filter((status) => sources.has(status.id))
      .map((status) => status.name);
    if (!names.length) return $localize`From nothing`;
    const joined = this.list.format(names);
    return $localize`From ${joined}:names:`;
  }

  protected show(id: string, open: boolean): void {
    this.opened.update((ids) => {
      const next = new Set(ids);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** Unchecking "Any status" starts from every other status checked: the same moves, now explicit. */
  protected any(status: Status, checked: boolean): void {
    const sources: Sources = checked
      ? 'any'
      : new Set(
          this.statuses()
            .map((each) => each.id)
            .filter((id) => id !== status.id),
        );
    this.draft.set(withSources(this.draft(), status.id, sources));
  }

  protected toggle(
    status: Status,
    sources: ReadonlySet<string>,
    id: string,
    checked: boolean,
  ): void {
    const next = new Set(sources);
    if (checked) next.add(id);
    else next.delete(id);
    this.draft.set(withSources(this.draft(), status.id, next));
  }
}
