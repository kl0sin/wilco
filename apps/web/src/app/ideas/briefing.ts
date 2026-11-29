import { NgTemplateOutlet } from '@angular/common';
import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import type { IdeaRow, IdeasBoard } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { Health } from '../ui/atoms/health';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { briefSections } from './briefing-sections';
import { dayWords, stateView, type StateView } from './idea-words';

/** One idea as Briefing words it: its state (`stateView`, the row's own words) and its signed sentence. */
interface Said {
  view: StateView;
  /** The sentence and who signed it; null when there is nothing to say. */
  line: { text: string; quoted: boolean; by: string } | null;
}

/**
 * Briefing, the list's second tab (ideas design, "The web: Briefing"; the prototype's `.brief`): the week as a short written page for a Monday meeting's screen, in one 800 px column. The list's own groups by the horizon-role field (`briefSections`): `now` in full, each idea a paragraph (the title, the health and the share with its "from", the owner, the latest sentence signed) under a sub-heading per open stage; an option with no role in full without them; Next and Later in short lines (Later its newest six, then "The rest of Later is in the list"); Not placed with who raised each; Shipped with its day and note; Not doing with its reason. Every sentence is signed. Presentational and read-only: no Update, no editing; a plain click on a title goes to the page's `openIdea`. The page projects what it says when nothing matches (`[empty]`) and the adder at its foot (`[foot]`), for people on the board. Deferred inside the route: its chunk loads when Briefing is opened.
 */
@Component({
  selector: 'app-briefing',
  imports: [NgTemplateOutlet, Face, Health, StatusGlyph],
  template: `
    <header>
      <h2 i18n>The week in ideas</h2>
      <p>{{ lead() }}</p>
    </header>
    @for (section of sections(); track section.key) {
      <section [attr.data-group]="section.key">
        <h3>
          {{ section.name }}
          @if (section.sentence) {
            <small>{{ section.sentence }}</small>
          }
        </h3>
        @if (section.form === 'full') {
          @if (section.stages; as stages) {
            @for (stage of stages; track stage.status.id) {
              <h4 class="sub">
                <app-status-glyph [color]="stage.status.color" />{{ stage.status.name }}
              </h4>
              @for (row of stage.items; track row.key) {
                <ng-container *ngTemplateOutlet="full; context: { $implicit: row }" />
              }
            }
          } @else {
            @for (row of section.items; track row.key) {
              <ng-container *ngTemplateOutlet="full; context: { $implicit: row }" />
            }
          }
        } @else {
          @for (row of section.items; track row.key) {
            @let said = say(row, section.form);
            <div class="short" [attr.data-key]="row.key">
              <a
                [href]="'/issues/' + row.key"
                [attr.data-peek]="row.key"
                [attr.aria-current]="row.key === openKey() ? 'true' : null"
                (click)="open($event, row.key)"
                >{{ row.title }}</a
              >
              <span class="r">
                @switch (section.form) {
                  @case ('next') {
                    <app-health [health]="said.view.mark" />
                    <ng-container *ngTemplateOutlet="share; context: { $implicit: said.view }" />
                  }
                  @case ('later') {
                    <app-health [health]="said.view.mark" />
                    <ng-container *ngTemplateOutlet="person; context: { $implicit: row }" />
                  }
                  @case ('placed') {
                    <ng-container *ngTemplateOutlet="person; context: { $implicit: row }" />
                  }
                  @default {
                    @if (row.doneWords; as words) {
                      <span class="ended"
                        ><app-status-glyph
                          [color]="section.form === 'shipped' ? 'st-done' : 'st-closed'"
                        />{{ day(words.at) }}</span
                      >
                    }
                  }
                }
              </span>
              <ng-container *ngTemplateOutlet="line; context: { $implicit: said }" />
            </div>
          }
        }
        @if (section.rest) {
          <a class="rest" href="/ideas" (click)="more($event, section.key)" i18n
            >The rest of Later is in the list</a
          >
        }
      </section>
    }
    @if (!sections().length) {
      <ng-content select="[empty]" />
    }
    <ng-content select="[foot]" />

    <ng-template #full let-row>
      @let said = say(row, 'full');
      <article class="full" [attr.data-key]="row.key">
        <h4>
          <a
            [href]="'/issues/' + row.key"
            [attr.data-peek]="row.key"
            [attr.aria-current]="row.key === openKey() ? 'true' : null"
            (click)="open($event, row.key)"
            >{{ row.title }}</a
          >
        </h4>
        <div class="meta">
          <app-health [health]="said.view.mark" />
          <ng-container *ngTemplateOutlet="share; context: { $implicit: said.view }" />
          <ng-container *ngTemplateOutlet="person; context: { $implicit: row }" />
        </div>
        <ng-container *ngTemplateOutlet="line; context: { $implicit: said }" />
      </article>
    </ng-template>
    <ng-template #share let-view>
      @if (view.share; as share) {
        <span class="share">
          @switch (share.kind) {
            @case ('bar') {
              <span class="bar" aria-hidden="true"><i [style.inline-size.%]="share.done"></i></span
              ><b [class.started]="share.done === 0">{{ share.text }}</b>
              @if (share.from; as from) {
                <span class="from" [title]="from.title">{{ from.text }}</span>
              }
            }
            @case ('delivered') {
              <span class="ended"><app-status-glyph color="st-done" />{{ share.text }}</span>
            }
            @default {
              <span class="from">{{ share.text }}</span>
            }
          }
        </span>
      }
    </ng-template>
    <ng-template #person let-row>
      @if (row.owner; as owner) {
        <span class="person"
          ><app-face [person]="owner" [size]="20" decorative />{{ owner.name }}</span
        >
      }
    </ng-template>
    <ng-template #line let-said>
      @if (said.line; as line) {
        <p class="say">
          @if (line.text) {
            {{ line.quoted ? '“' + line.text + '”' : line.text }}&ngsp;
          }
          <span class="by">{{ line.by }}</span>
        </p>
      }
    </ng-template>
  `,
  styles: `
    /* The prototype's .brief at its measures: an 800 px column; the page's heading 44/46 (36/38 narrow); sections 44 apart, heads 28/32; a paragraph 18/26 with the sentence at 16/26; a short line 15.5/22 with its line at 14/21. */
    :host {
      --brief-width: 800px;
      --brief-pad: 28px 28px 80px;
      --brief-gap: 44px;
      --head-size: var(--fs-display-reading);
      --head-line: var(--lh-display-reading);
      --sec-size: var(--fs-display-section);
      --title-size: 18px;
      --title-line: 26px;
      --say-size: var(--fs-lead);
      --say-line: 26px;
      --short-size: 15.5px;
      --short-line: 22px;
      --line-size: var(--fs-body);
      --line-line: 21px;
      --meta-size: 13.5px;
      --bar: 160px;
      --bar-short: 72px;
      --sub-top: 22px;
      --rule: inset 0 1px 0 var(--hairline);
      display: block;
      max-inline-size: var(--brief-width);
      margin-inline: auto;
      padding: var(--brief-pad);
    }
    h2 {
      margin: 0;
      font: var(--fw-display) var(--head-size) / var(--head-line) var(--font-display);
      letter-spacing: var(--tracking-display);
    }
    header p {
      margin: var(--space-8) 0 0;
      max-inline-size: 62ch;
      font-size: var(--fs-emphasis);
      line-height: var(--lh-lead);
      color: var(--text2);
    }
    section {
      margin-block-start: var(--brief-gap);
    }
    h3 {
      display: flex;
      align-items: baseline;
      gap: var(--space-14);
      margin: 0 0 var(--space-6);
      font: var(--fw-display) var(--sec-size) / var(--lh-display-section) var(--font-display);
    }
    small {
      font: var(--fw-regular) var(--fs-small) / var(--lh-small) var(--font-sans);
      color: var(--text3);
    }
    h4 {
      margin: 0;
      font-size: var(--title-size);
      line-height: var(--title-line);
      font-weight: var(--fw-strong);
      text-wrap: balance;
    }
    /* The idea the preview shows: its title in the hover's look while open, its own mark beside the list's press fill. */
    a:hover,
    a[aria-current='true'] {
      text-decoration: underline;
      text-decoration-color: var(--control-ring);
      text-underline-offset: var(--space-4);
    }
    .sub {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      margin: var(--sub-top) 0 var(--space-4);
      font-size: var(--fs-small);
      line-height: var(--lh-body);
      color: var(--text2);
    }
    .full {
      padding: var(--space-18) 0 var(--space-20);
      box-shadow: var(--rule);
    }
    .sub + .full {
      padding-block-start: var(--space-8);
      box-shadow: none;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-20);
      margin-block-start: var(--space-8);
      font-size: var(--meta-size);
      line-height: var(--lh-body);
      color: var(--text2);
    }
    .share,
    .person,
    .ended {
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
      white-space: nowrap;
    }
    .person {
      gap: var(--space-8);
    }
    .ended {
      gap: var(--space-6);
    }
    .bar {
      display: block;
      inline-size: var(--bar);
      block-size: var(--space-4);
      border-radius: var(--radius-bar);
      background: var(--strip-track);
      overflow: hidden;
    }
    .bar i {
      display: block;
      block-size: 100%;
      background: var(--st-done);
    }
    .share b {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
    .share b.started {
      color: var(--text2);
      font-weight: var(--fw-regular);
    }
    .from {
      color: var(--text3);
      font-size: var(--fs-caption);
    }
    .full .say {
      margin: var(--space-10) 0 0;
      max-inline-size: 66ch;
      font-size: var(--say-size);
      line-height: var(--say-line);
      color: var(--text2);
      text-wrap: pretty;
    }
    .by {
      font-size: var(--fs-small);
      color: var(--text3);
      white-space: nowrap;
    }
    .short {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--space-4) var(--space-20);
      align-items: baseline;
      padding: var(--space-14) 0;
      box-shadow: var(--rule);
    }
    .short > a {
      font-size: var(--short-size);
      line-height: var(--short-line);
      font-weight: var(--fw-semibold);
    }
    .r {
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
      font-size: var(--fs-small);
      color: var(--text2);
      white-space: nowrap;
    }
    .r .bar {
      inline-size: var(--bar-short);
    }
    .short .say {
      grid-column: 1 / -1;
      margin: 0;
      max-inline-size: 70ch;
      font-size: var(--line-size);
      line-height: var(--line-line);
      color: var(--text3);
    }
    .rest {
      display: inline-block;
      margin-block-start: var(--space-8);
      font-size: var(--fs-small);
      color: var(--text2);
      text-decoration: underline;
      text-decoration-color: var(--control-ring);
      text-underline-offset: var(--space-4);
    }
    @media (width < 640px) {
      :host {
        --brief-pad: 20px 0 60px;
        --head-size: 36px;
        --head-line: 38px;
        --sec-size: 26px;
        --bar: 110px;
      }
      h3 {
        flex-direction: column;
        gap: var(--space-2);
      }
      .short {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class Briefing {
  /** The board as the list shows it: the same read, through the same filters. */
  readonly board = input.required<IdeasBoard>();
  readonly now = input<Date>(new Date(0));
  /** The idea the preview shows, said as the current one. */
  readonly openKey = input<string | null>(null);
  /** A title opened by a plain click: the page's `openIdea`. */
  readonly opened = output<string>();
  /** "The rest of Later is in the list": the group to open on the list. */
  readonly rest = output<string>();
  /** The app's locale, as the list's rows take it, for every day said here. */
  private readonly locale = inject(LOCALE_ID);
  protected readonly sections = computed(() => briefSections(this.board()));
  private readonly shipped = computed(
    () => this.board().statuses.find((status) => status.category === 'done')?.id,
  );
  /** "Friday 27 November. What we are doing now, …". */
  protected readonly lead = computed(() => {
    const now = this.now();
    const parts = new Intl.DateTimeFormat(this.locale, {
      weekday: 'long',
      month: 'long',
    }).formatToParts(now);
    const part = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
    const date = `${part('weekday')} ${now.getDate()} ${part('month')}`;
    return $localize`${date}:date:. What we are doing now, what comes next and later, and what shipped, in the list’s order. Every line opens the idea.`;
  });

  protected day(iso: string): string {
    return dayWords(iso, this.now(), this.locale);
  }

  /** An idea's state and its signed sentence, by the section's form. */
  protected say(row: IdeaRow, form: string): Said {
    const view = stateView(row, row.status.id === this.shipped(), this.now(), this.locale);
    if (form === 'shipped' || form === 'not_doing') {
      const words = row.doneWords;
      return {
        view,
        line: words?.note ? { text: words.note, quoted: false, by: words.by.name } : null,
      };
    }
    if (form !== 'placed' && view.signer && view.say)
      return {
        view,
        line: {
          text: view.say.text,
          quoted: form === 'full' && !view.say.bare,
          by: `${view.signer.person.name}, ${view.signer.day}`,
        },
      };
    const raised = $localize`Raised by ${row.raisedBy.name}:name:, ${dayWords(row.createdAt, this.now(), this.locale)}:day:`;
    return { view, line: { text: row.pitch, quoted: false, by: raised } };
  }

  protected open(event: MouseEvent, key: string): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.opened.emit(key);
  }

  protected more(event: MouseEvent, key: string): void {
    event.preventDefault();
    this.rest.emit(key);
  }
}
