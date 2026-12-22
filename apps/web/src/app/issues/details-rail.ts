import { NgTemplateOutlet } from '@angular/common';
import { DatePipe } from '../ui/format/date';
import {
  Component,
  DestroyRef,
  Injector,
  LOCALE_ID,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
  type Signal,
} from '@angular/core';
import type {
  CodeIssueEnvironments,
  CodeReleaseSuggestion,
  CustomValue,
  EpicRef,
  Issue,
  Priority,
  PersonRef,
  ProjectDetail,
  Size,
  SprintList,
  UpdateIssue,
} from '@wilco/contracts';
import { RouterLink } from '@angular/router';
import { ReleaseSuggestion } from '../code/release-suggestion';
import { WhereCard, furthest, sinceDay } from '../code/where-card';
import { SessionStore } from '../session/session.store';
import { formatDay } from '../ui/atoms/sprint-meter';
import { NOW } from '../ui/format/now';
import { ButtonDirective } from '../ui/atoms/button';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Icon } from '../ui/atoms/icon';
import { PersonLabel } from '../ui/atoms/person-label';
import { requestStateWords } from '../ui/format/request-time';
import { namesWords, previewOf, seenByWords } from './request-line';
import { PriorityLabel } from '../ui/atoms/priority-label';
import { SizeChip } from '../ui/atoms/size-chip';
import { SizeLabel } from '../ui/atoms/size-label';
import { StatusLabel } from '../ui/atoms/status-label';
import { TypeLabel } from '../ui/atoms/type-label';
import { Disclosure } from '../ui/molecules/disclosure';
import { Select, SelectOptionTemplate } from '../ui/molecules/select';
import { ColourProperty } from './colour-property';
import { ADD_ORGANISATION_OPTIONS, boardOptionsLine } from './add-options';
import { CustomFieldProperty } from './custom-field-property';
import { fieldsFor } from './custom-value';
import { LabelsProperty } from './labels-property';
import { ParentProperty } from './parent-property';
import { ID_PREFIX } from './id-prefix';
import {
  assigneeOptions,
  personOption,
  priorityOptions,
  sizeOptions,
  SPRINT_ACTIVE,
  SPRINT_ENDED,
  sprintOption,
  sprintOptions,
  typeOption,
  typeOptions,
} from './property-options';

/** A custom value as one comparable string; none and null are the same. */
const valueKey = (value: unknown): string => JSON.stringify(value ?? null);

/** Whether the window is under 640 px, followed as it changes: what a rail's host on the page passes as `narrow`. Call it in an injection context. */
export function narrowWindow(): Signal<boolean> {
  const narrow = signal(false);
  if (typeof matchMedia !== 'function') return narrow;
  const query = matchMedia('(width < 640px)');
  narrow.set(query.matches);
  const follow = (event: MediaQueryListEvent) => narrow.set(event.matches);
  query.addEventListener('change', follow);
  inject(DestroyRef).onDestroy(() => query.removeEventListener('change', follow));
  return narrow.asReadonly();
}

/** One row of an idea's Details: a built-in row, or a field the project shows (the idea's part says which, by role, and which are scales). */
export type IdeaRailRow =
  | 'health'
  | 'stage'
  | 'owner'
  | 'raised'
  | 'key'
  | { field: string; readOnly: boolean; scale?: boolean; shared?: boolean };

/** The issue's Details (issue-c-rail frames 01 to 08, issue-c frames 01, 05 and 09): a card of rows, a 96 px term (112 with the project's custom fields) and its value, 28 high (36 under 640, for touch), grouped by two hairlines into who, what and when. Status and Reporter are read-only (the status's control is the header's pill); Assignee, Type, Priority and Size are property selects that open inside the rail, the people with a search; Labels are chips with Edit labels; a standard issue has its Parent row after Sprint, an epic its Colour row there instead (a select of the five for a project Admin) and Size only when it has one (epics design); the project's custom fields for the issue's type follow in their own group (`app-custom-field-property`). A person who may not change the issue reads the same values without a control. Under 640 the rows fold into a closed Details disclosure that summarises the values. Emits each change only when it differs from the issue's value; the page saves it. The pickers are controlled: they show the issue's value, so a refused choice goes back with the issue the store puts back. */
import { LIVE_TAGS, type Who } from '../live/live-tags';
import { WhoTag } from '../ui/atoms/who-tag';
import { WholeKeys } from '../ui/atoms/whole-keys';
@Component({
  selector: 'app-details-rail',
  imports: [
    WhoTag,
    ButtonDirective,
    CustomerFace,
    Icon,
    ColourProperty,
    CustomFieldProperty,
    DatePipe,
    NgTemplateOutlet,
    Disclosure,
    LabelsProperty,
    ParentProperty,
    PersonLabel,
    PriorityLabel,
    ReleaseSuggestion,
    Select,
    SelectOptionTemplate,
    SizeChip,
    SizeLabel,
    StatusLabel,
    TypeLabel,
    RouterLink,
    WhereCard,
    WholeKeys,
  ],
  templateUrl: './details-rail.html',
  styles: `
    /* --rail-row is public to the rows' parts (the Labels value lines its chips and its pen up with it); every property control under the rail (the selects, a custom field's value) takes it as its --prop-row, inherited, so the rows stay one height at every width. */
    :host {
      --rail-label: 96px;
      --rail-row: var(--control-sm);
      --prop-row: var(--rail-row);
      --rail-rule-box: 1px;
      display: block;
      min-inline-size: 0;
      container: rail / inline-size;
    }
    /* With custom fields the term column is 112, so "Estimate hours" and "Needs design" keep to one line (the mockups report's ruling C1-I18); a longer name ends in an ellipsis, whole in its title and in its control's name. */
    .with-fields {
      --rail-label: 112px;
    }
    .term {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    /* An idea's terms run long ("Customer segments", as the prototype wraps it): a term takes a second line, its first line where a one-line term sits, beside the value. A delivery issue's terms are short and keep the ellipsis. */
    .idea dt {
      box-sizing: border-box;
      align-items: flex-start;
      padding-block: calc((var(--rail-row) - var(--lh-small)) / 2);
    }
    .idea .term {
      white-space: normal;
    }
    /* The page card (.wl-card) with the rail's own padding and type. */
    .rail {
      padding: var(--space-16) var(--space-16) var(--space-14);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    h2 {
      margin-block: 0 var(--space-8);
      margin-inline: var(--space-8) 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
    }
    dl {
      display: grid;
      gap: var(--space-2);
      margin: 0;
    }
    dl > div {
      position: relative;
      display: grid;
      grid-template-columns: var(--rail-label) minmax(0, 1fr);
      align-items: start;
    }
    /* Who changed this field just now (live updates design, option B), for 4 s: the value goes snug to its words and the tag stands after it in the row's free room, so it never covers the value (the owner's call, 2026-12-11). */
    dl > div:has(> .row-tag) {
      grid-template-columns: var(--rail-label) minmax(0, max-content) minmax(0, 1fr);
    }
    .row-tag {
      justify-self: start;
      margin-block-start: calc((var(--rail-row) - var(--control-tag)) / 2);
      margin-inline: var(--space-6) var(--space-8);
      /* Its nowrap name makes its min-content wide: the area less the margins holds it, else it would run past them. */
      max-inline-size: calc(100% - var(--space-6) - var(--space-8));
    }
    /* Beside a read-only value (Status): the value keeps its width, the tag takes what is left (who-tag: the name whole and the assistant dropped, then the name cut). */
    .inline-tag {
      flex: 0 1 auto;
      margin-inline-start: var(--space-6);
    }
    .value > app-status-label:has(+ .inline-tag) {
      flex: none;
    }
    /* A hairline between two groups, inset to the rows' text, drawn as the rail mockup's separator row (.rl .gap): 6 above and 6 below it besides the rows' 2, so a group starts 45 under the row before it. */
    .group {
      position: relative;
      margin-block-start: calc(2 * var(--space-6) + var(--rail-rule-box) + var(--space-2));
    }
    .group::before {
      content: '';
      position: absolute;
      inset-block-start: calc(-1 * (var(--space-6) + var(--rail-rule-box) + var(--space-2)));
      inset-inline: var(--space-8);
      block-size: var(--rail-rule-box);
      box-shadow: var(--divider);
    }
    dt {
      display: flex;
      align-items: center;
      min-block-size: var(--rail-row);
      padding-inline-start: var(--space-8);
      color: var(--text2);
    }
    dd {
      margin: 0;
      min-inline-size: 0;
    }
    /* A read-only value starts where a select's value does: both padded 8. */
    .value {
      display: flex;
      align-items: center;
      min-block-size: var(--rail-row);
      min-inline-size: 0;
      padding-inline: var(--space-8);
    }
    .value > app-customer-face {
      margin-inline-end: var(--space-6);
    }
    /* A glyph before a read-only value's words (Visible to's eye), quiet, as far from them as a type's icon (details-request option A). */
    .value > .glyph {
      flex: none;
      margin-inline-end: var(--space-8);
      color: var(--text3);
    }
    /* A value of two lines (Request: its state, the kind under it), the first beside its term as a one-line value sits. */
    .two {
      display: flex;
      flex-direction: column;
      padding: calc((var(--rail-row) - var(--lh-small)) / 2) var(--space-8);
      overflow-wrap: anywhere;
    }
    /* Whole words that wrap, never past the rail (a long release name): the trigger's None, and the same words for a reader who cannot change the release. */
    .said {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .line {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    /* "· active" after a sprint's name, quieter (sprint frame 17); in the chosen option it takes the label's colour. */
    .quiet {
      color: var(--value-label-quiet, var(--text3));
    }
    /* "From the code" (release planning design): lines under a hairline, in the card's own padding. */
    .from-code {
      margin: var(--space-12) var(--space-8) 0;
      padding-block-start: var(--space-12);
      box-shadow: var(--divider);
    }
    .from-code h3 {
      margin: 0 0 var(--space-4);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .kept {
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .release {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
    .created,
    .key {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
      font-variant-numeric: tabular-nums;
    }
    app-disclosure {
      --disclosure-indent: 0;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-14);
      padding-block: var(--space-4);
      padding-inline: var(--space-20) 0;
      color: var(--text2);
    }
    @media (width < 640px) {
      :host {
        --rail-row: var(--control-lg);
      }
      .rail {
        padding: var(--space-6) var(--space-16) var(--space-10);
      }
    }
    /* A sheet 640 to 960 wide (option B, details-768 prototype): the card takes the column's width and its rows stand in two columns, each from the card's top, who and what on the left, the plan and the dates on the right (\`.column-start\` opens it). Only a card that is wide (a sample at the rail's own 380 keeps one column). A group that opens a column takes no hairline; the others keep the rail's spacing (the grid's 2 between rows, the group's 17 above it). */
    @container sheet (640px <= width < 960px) {
      @container rail (width >= 480px) {
        dl {
          display: block;
          columns: 2;
          column-gap: var(--space-2);
        }
        dl > div {
          break-inside: avoid;
        }
        dl > div + div {
          margin-block-start: var(--space-2);
        }
        dl > div + div.group {
          margin-block-start: calc(2 * var(--space-6) + var(--rail-rule-box) + 2 * var(--space-2));
        }
        dl > div + div.column-start {
          break-before: column;
          margin-block-start: 0;
        }
        dl > div.column-start::before {
          content: none;
        }
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      :host {
        --rail-row: var(--control-lg);
      }
      .rail {
        padding: var(--space-6) var(--space-16) var(--space-10);
      }
    }
  `,
})
export class DetailsRail {
  /** Before each fixed id (`id-prefix.ts`): empty on the page, the frame's own in a preview. */
  protected readonly ids = inject(ID_PREFIX);
  readonly issue = input.required<Issue>();
  readonly project = input.required<ProjectDetail | null>();
  /** "View as customer" was followed: the page puts the composer back on the internal note. */
  readonly viewedAs = output();
  /** The customer who raised the request, when they are its reporter: drawn with the customer's face and their company's short name. */
  protected readonly customerReporter = computed(() => {
    const { reporter, request } = this.issue();
    return request?.requester && reporter?.id === request.requester.id
      ? { name: request.requester.name, mark: request.company.mark }
      : null;
  });
  protected readonly stateWords = requestStateWords;
  protected readonly seenBy = seenByWords;
  protected readonly preview = previewOf;
  private readonly tags = inject(LIVE_TAGS, { optional: true });
  /** Who changed a field just now, by its history name (`status`, `assignee`, …): a list of one while the tag stands, so a tag shown again is drawn anew. */
  protected whoOf(field: string): Who[] {
    const who = this.tags?.().get(field);
    return who ? [who] : [];
  }
  /** Who the issue can be assigned to. */
  readonly people = input.required<readonly PersonRef[]>();
  readonly canUpdate = input(false);
  readonly labelsEditing = input(false);
  readonly labelsDraft = input<string | null>(null);
  readonly labelsError = input('');
  /** The project's open sprints for the Sprint row's choices; null shows the row as text (still loading, or a person who may not plan). */
  readonly sprints = input<SprintList | null>(null);
  /** The sentence of a refused save, by custom field id. */
  readonly fieldErrors = input<Readonly<Record<string, string>>>({});
  /** The project's epics for the Parent row's menu, null until read. */
  readonly epics = input<readonly EpicRef[] | null>(null);
  /** The epics read are all the project has. */
  readonly epicsComplete = input(true);
  /** A change; with `version` when a custom field's value changed while it was open, the version it opened on, so the save meets the conflict as Labels does (review 2026-12-11). */
  readonly changed = output<Omit<UpdateIssue, 'version'> & { version?: number }>();
  /** The sprint chosen in the Sprint row, or null for the backlog; only when it differs from the issue's. */
  readonly planned = output<number | null>();
  /** The epic chosen in the Parent row, or null for none; only when it differs from the issue's. */
  readonly parented = output<string | null>();
  /** Words typed in the Parent menu when the epics read are not all there are. */
  readonly epicSearch = output<string>();
  readonly labelsEdit = output();
  readonly labelsTyped = output<string>();
  readonly labelsSave = output<{ back: boolean }>();
  readonly labelsCancel = output();
  /** An idea's Details rows in their groups, as the idea's part orders them by role (ideas design, "Details"); on an idea's page the rail draws these instead of an issue's rows. Health's value is the content marked `health`. */
  readonly ideaGroups = input<readonly (readonly IdeaRailRow[])[]>([]);
  /** How many of those groups stand in the left column on a sheet 640 to 960 wide (who and what); the rest open the right one. */
  readonly ideaLeft = input(1);
  protected readonly idea = computed(() => this.issue().projectKind === 'ideas');
  protected readonly fieldOf = (row: IdeaRailRow) =>
    typeof row === 'object'
      ? (this.project()?.fields.find((field) => field.id === row.field) ?? null)
      : null;
  protected readonly readOnly = (row: IdeaRailRow) => typeof row === 'object' && row.readOnly;
  protected readonly scaleOf = (row: IdeaRailRow) => typeof row === 'object' && row.scale === true;
  /** Owners and Admins define the organisation's fields (decision 18), so they add a project field's options. */
  private readonly mayDefine = computed(() =>
    this.injector.get(SessionStore).can('defineFields', 'Organisation'),
  );
  /** What a project field's open menu says while it has no option: where options are added, for Owners and Admins (`add-options.ts`). */
  protected readonly optionsWhere = computed(() =>
    this.mayDefine() ? ADD_ORGANISATION_OPTIONS : undefined,
  );
  /** The same for an idea's board field, said to the people who edit the idea, who are on the board (`boardOptionsLine`). */
  protected readonly ideaOptionsWhere = (row: IdeaRailRow) =>
    typeof row === 'object' ? boardOptionsLine(row, this.mayDefine()) : undefined;
  protected readonly detailsName = $localize`Details`;
  protected readonly priorities = priorityOptions();
  /** The trigger draws the chip alone, so its name holds the chip's letters where the words do not ("Size: XL, Extra large"; the label is in the name, WCAG 2.5.3); "Size: Medium" holds its M already. */
  protected readonly sizes = sizeOptions().map((option) =>
    option.size && !option.label.toUpperCase().includes(option.size)
      ? { ...option, shownAs: `${option.size}, ${option.label}` }
      : option,
  );
  protected readonly assignees = computed(() =>
    assigneeOptions(this.people(), this.injector.get(SessionStore).person()?.id),
  );
  protected readonly types = computed(() => typeOptions(this.project()?.types ?? []));
  /** The assignee and the type as the trigger shows them when the pickers no longer offer them (a person who left, a type the project dropped). */
  protected readonly assigneeShown = computed(() => {
    const assignee = this.issue().assignee;
    return assignee ? personOption(assignee) : undefined;
  });
  protected readonly typeShown = computed(() => typeOption(this.issue().type));
  protected readonly sprintChoices = computed(() => {
    const list = this.sprints();
    return list ? sprintOptions(list) : [];
  });
  /** The Sprint row is a choice for an open issue, once the sprints are read, for a person who may plan; a done issue keeps the sprint it was done in (plan decision 38). */
  protected readonly sprintEditable = computed(
    () => this.canUpdate() && this.sprints() !== null && this.issue().resolvedAt === null,
  );
  /** What the row says: the issue's open sprint, else where it shows: the backlog when open, and when done the ended sprint it stays in (plan decision 38; `endedWord` after it, flow scan 2026-12-18) or nowhere ("None", plan decision 35). */
  protected readonly sprintText = computed(() => {
    const issue = this.issue();
    if (issue.sprint) return issue.sprint.name;
    if (issue.resolvedAt === null) return $localize`Backlog`;
    return issue.endedSprint?.name ?? $localize`None`;
  });
  /** A done issue's ended sprint: its name is followed by this word, quiet, as "· active" is. */
  protected readonly sprintEnded = computed(
    () => !this.issue().sprint && this.issue().resolvedAt !== null && !!this.issue().endedSprint,
  );
  protected readonly activeWord = SPRINT_ACTIVE;
  protected readonly endedWord = SPRINT_ENDED;
  /** An open sprint the list does not hold yet, drawn in the trigger as the issue has it. Drawn without "· active": the issue's sprint reference carries no state, so a sprint that began after the list was read says so once the list is read again. */
  protected readonly sprintShown = computed(() => {
    const sprint = this.issue().sprint;
    return sprint ? sprintOption(sprint.name, sprint.number) : undefined;
  });
  /** The Parent row: a standard issue of a project with an epic-level type (epics design, "The web: the Parent row"). */
  protected readonly parentShown = computed(
    () =>
      this.issue().type.level === 'standard' &&
      (this.project()?.types.some((type) => type.level === 'epic') ?? false),
  );
  /** An epic's colour for its Colour row, in Parent's place (epics design, "The web: the epic page"); null on a standard issue. */
  protected readonly colour = computed(() =>
    this.issue().type.level === 'epic' ? this.issue().epicColor : null,
  );
  /** The project's fields this issue shows (decision 24): for its type, in the organisation's order. */
  protected readonly fields = computed(() =>
    fieldsFor(this.project()?.fields ?? [], this.issue().type.id),
  );
  private readonly properties = viewChildren(CustomFieldProperty);
  protected readonly nobody = (query: string) =>
    $localize`Nobody matches “${query}:query:”. Check the spelling.`;
  /** The rail as a closed disclosure (owner's default, issue-c frame 09): its host's call, the window under 640 on the page (`narrowWindow`); a preview's rail is always open (issue preview design, call 25). */
  readonly narrow = input(false);
  protected readonly open = signal(false);
  /** Where the issue's code has landed (`GET /issues/:key/environments`): the Environment and Release rows when the project has environments (code-and-releases design, "Details, the Environment row"), the Release row alone when it has none and a release holds the issue ("The issue's release without environments"); null draws none. */
  readonly environments = input<CodeIssueEnvironments | null | undefined>(null);
  /** `undefined` above: a project with environments still reads where the issue is; the two rows hold their room. */
  protected readonly reading = computed(() => this.environments() === undefined);
  protected readonly where = computed(() => this.environments() ?? null);
  /** The row that opens the right column on a sheet 640 to 960 wide (the plan and the dates): Sprint, or in a project with sprints off, which draws no Sprint row (sprints switch design), the first row drawn after its place. */
  protected readonly planStart = computed(() => {
    if (this.project()?.sprints !== false) return 'sprint';
    if (this.reading() || this.where()?.environments.length) return 'environment';
    if (this.where()) return 'release';
    if (this.parentShown()) return 'parent';
    return this.colour() ? 'colour' : 'labels';
  });
  /** The Release row's choices (release planning design, "The issue"): the planned releases, each with "next · Fri 11 Dec" or its target, then None with how it joins by itself; null (the row as words) for a person who may not plan, or while the issue is in an open or shipped release. */
  protected readonly releaseChoices = computed(() => {
    const where = this.where();
    // An epic never joins a release (the API refuses it): its row stays words.
    if (
      !where ||
      !this.canUpdate() ||
      this.issue().type.level === 'epic' ||
      (where.release && where.release.state !== 'planned')
    )
      return null;
    // By environments (two or more), a cut is taken from the one before the last.
    const cutFrom = where.environments.length > 1 ? where.environments.at(-2)!.name : null;
    const target = (iso: string | null) =>
      iso === null ? $localize`no target yet` : formatDay(iso, this.locale);
    return [
      ...where.planned.map((one) => ({
        value: one.name as string | null,
        name: one.name,
        label:
          one.target === null
            ? $localize`${one.name}:name: · no target`
            : `${one.name} · ${formatDay(one.target, this.locale)}`,
        hint: one.next ? $localize`next · ${target(one.target)}:target:` : target(one.target),
      })),
      {
        value: null,
        name: $localize`None`,
        label: this.noneWords(),
        // In a release, None takes it out for good (an exclusion), as the command menu's No release says; in none, it says how it joins.
        hint: where.release
          ? $localize`stays out until someone plans it`
          : cutFrom
            ? $localize`joins the next release when it reaches ${cutFrom}:environment:`
            : $localize`joins the next release when Done`,
      },
    ];
  });
  /** The Release row of an issue in no release (solved-when-shipped design, "Details' Release row"): on a request whose fix is in a release, "None · its fix, DSP-55, is in 1.1" ("None · its fix is in work in another project" when only what the reader cannot read holds it); with a blocker open again since its Done, "None · its fix, DSP-55, is open again" ("None · its fix, DSP-56, is in 1.1 and DSP-55 is open again"); else "None". */
  protected readonly noneWords = computed(() => {
    const keys: string[] = [];
    const releases: string[] = [];
    const again: string[] = [];
    let hidden = false;
    for (const one of this.issue().request?.fix ?? []) {
      if ('hidden' in one) hidden = true;
      else if (one.reopened) again.push(one.key);
      else if (one.self || !one.release) continue;
      else if ('hidden' in one.release) hidden = true;
      else {
        keys.push(one.key);
        const name =
          one.release.project === null
            ? one.release.name
            : `${one.release.project} ${one.release.name}`;
        if (!releases.includes(name)) releases.push(name);
      }
    }
    const open = again.length
      ? again.length === 1
        ? $localize`${namesWords(again)}:keys: is open again`
        : $localize`${namesWords(again)}:keys: are open again`
      : null;
    if (releases.length) {
      const where = namesWords([
        ...releases,
        ...(hidden ? [$localize`work in another project`] : []),
      ]);
      return open
        ? $localize`None · its fix, ${namesWords(keys)}:keys:, is in ${where}:releases: and ${open}:open:`
        : $localize`None · its fix, ${namesWords(keys)}:keys:, is in ${where}:releases:`;
    }
    if (open)
      return hidden
        ? $localize`None · its fix is in work in another project and ${open}:open:`
        : again.length === 1
          ? $localize`None · its fix, ${namesWords(again)}:keys:, is open again`
          : $localize`None · its fix, ${namesWords(again)}:keys:, are open again`;
    return hidden ? $localize`None · its fix is in work in another project` : $localize`None`;
  });
  /** "Kept in 2.6 by you, though its code is on staging. A new branch or pull request naming DSP-247 would ask again." */
  protected keptWords(one: CodeReleaseSuggestion): string {
    const reader = this.injector.get(SessionStore).person()?.id;
    const by = one.answeredBy?.id === reader ? $localize`you` : (one.answeredBy?.name ?? '');
    const env = one.evidence.commit?.environment ?? '';
    return $localize`Kept in ${one.from}:release: by ${by}:who:, though its code is on ${env}:environment:. A new branch or pull request naming ${one.issue.key}:key: would ask again.`;
  }
  protected day(iso: string): string {
    return formatDay(iso, this.locale);
  }
  protected readonly noTargetWord = $localize`no target`;
  /** The Release picker's choice, only when it differs from the issue's, or when it plans the next release the issue is in by fact (release planning design: "a change too"; it then stays when reopened). */
  readonly released = output<string | null>();
  protected pickRelease(name: string | null): void {
    const release = this.where()?.release ?? null;
    if (name !== (release?.name ?? null) || (name !== null && release?.byFact))
      this.released.emit(name);
  }
  /** "staging · since yesterday": the furthest environment reached; null says "None yet". */
  protected readonly landed = computed(() => {
    const where = this.where();
    const far = where && furthest(where);
    return far
      ? { name: far.name, since: sinceDay(new Date(far.at), this.now(), this.locale) }
      : null;
  });
  protected readonly projectKey = computed(() => {
    const key = this.issue().key;
    return key.slice(0, key.lastIndexOf('-'));
  });
  protected readonly openWord = $localize`open`;
  protected readonly shippedWord = $localize`shipped`;
  private readonly now = inject(NOW);
  private readonly injector = inject(Injector);
  private readonly locale = inject(LOCALE_ID);
  private readonly labels = viewChild(LabelsProperty);
  private readonly parentProperty = viewChild(ParentProperty);

  protected pickAssignee(id: string | null): void {
    if (id !== (this.issue().assignee?.id ?? null)) this.changed.emit({ assigneeId: id });
  }

  protected pickType(id: string): void {
    if (id !== this.issue().type.id) this.changed.emit({ typeId: id });
  }

  protected pickPriority(priority: Priority): void {
    if (priority !== this.issue().priority) this.changed.emit({ priority });
  }

  /** The value and version each open custom field opened on. */
  private readonly pins = new Map<string, { value: string; version: number }>();

  protected pinValue(id: string): void {
    this.pins.set(id, {
      value: valueKey(this.issue().customValues[id]),
      version: this.issue().version,
    });
  }

  protected pickValue(id: string, value: CustomValue | null): void {
    const pin = this.pins.get(id);
    this.pins.delete(id);
    const change = { customValues: { [id]: value } };
    this.changed.emit(
      pin && pin.value !== valueKey(this.issue().customValues[id])
        ? { ...change, version: pin.version }
        : change,
    );
  }

  protected pickSprint(sprint: number | null): void {
    if (sprint !== (this.issue().sprint?.number ?? null)) this.planned.emit(sprint);
  }

  protected pickSize(size: Size | null): void {
    if (size !== this.issue().size) this.changed.emit({ size });
  }

  /** The Labels field while it is open, otherwise Edit labels. */
  focusLabels(): void {
    this.labels()?.focus();
  }

  /** After an Undo of a parent change: the Parent row's control. */
  focusParent(): void {
    this.parentProperty()?.focus();
  }

  /** After a save of a custom field was refused: focus on its control, which its error line describes. */
  focusFieldError(id: string): void {
    const index = this.fields().findIndex((field) => field.id === id);
    this.properties()[index]?.focusError();
  }

  /** After Enter was refused: the Labels field's error is read where focus lands, or said when the field already has it. */
  focusLabelsError(): void {
    this.labels()?.focusError();
  }
}
