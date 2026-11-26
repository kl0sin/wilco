import { Component, computed, signal } from '@angular/core';
import type { IssueLink, IssueListItem, LinkAs, PersonRef } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { IssueList } from '../issues/issue-list';
import { LinksSection } from '../issues/links-section';
import { fleetIssue, issueLink, listItem, listedProject, status } from '../issues/testing';

const person = (n: number, name: string): PersonRef => ({
  id: `019aa0c0-0000-7000-8000-00000000000${n}`,
  name,
  image: null,
});
const ANNA = person(1, 'Anna K.');
const PIOTR = person(2, 'Piotr');
const JAN = person(3, 'Jan S.');
const TOM = person(4, 'Tom R.');
const MAJA = person(5, 'Maja W.');
const ISSUE = { id: '019aa0c0-0000-7000-8000-000000000214', key: 'DSP-214' };
const link = (
  key: string,
  as: LinkAs,
  title: string,
  state: string,
  who: PersonRef | null,
): IssueLink => {
  const made = issueLink(key, as, { assignee: who });
  return { ...made, issue: { ...made.issue, title, status: status(state) } };
};
const hit = (key: string, title: string, state = 'To do'): IssueListItem =>
  listItem(
    fleetIssue({
      id: issueLink(key, 'relates').issue.id,
      key,
      projectKey: key.slice(0, key.indexOf('-')),
      title,
      status: status(state),
    }),
  );

/** Every group: an open and a done blocker, a cross-project row, a duplicate, a relates, and a row whose other end is in an archived project (no Remove). */
const FEW: IssueLink[] = [
  link(
    'DSP-212',
    'blocked_by',
    'Keep the active route when the app goes to the background',
    'In progress',
    ANNA,
  ),
  link('DSP-198', 'blocked_by', 'Read the phone call state from the OS', 'Done', JAN),
  link(
    'DPF-41',
    'blocks',
    'Dock door scanner drops the route id when the shift changes',
    'To do',
    null,
  ),
  link('DSP-233', 'duplicates', 'Route lost after a call on the old Android build', 'Done', TOM),
  link('ARC-3', 'duplicated_by', 'Old route export drops the active leg', 'Done', null),
  link(
    'DSP-209',
    'relates',
    'Navigation resumes at the wrong leg after the app is killed',
    'Code review',
    MAJA,
  ),
];
const MANY: IssueLink[] = [
  ...FEW,
  link(
    'DSP-219',
    'blocked_by',
    'Keep the stop list scrolled to the active stop after a call',
    'To do',
    PIOTR,
  ),
  link(
    'DPF-52',
    'blocks',
    'Dock door shows the wrong route after the driver changes shift',
    'In progress',
    JAN,
  ),
  link('DSP-244', 'relates', 'Call screen hides the next turn on small phones', 'To do', null),
  link(
    'DSP-245',
    'relates',
    'Ring tone mutes the turn-by-turn voice for the rest of the leg',
    'Code review',
    TOM,
  ),
];
const PROJECTS = [
  listedProject('DSP', 'Dispatch'),
  listedProject('DPF', 'Depot floor'),
  listedProject('QA', 'Road tests', { role: 'Viewer' }),
  listedProject('ARC', 'Old routes', { archivedAt: '2026-11-01T08:00:00.000Z' }),
];
const RESULTS: IssueListItem[] = [
  hit('DSP-201', 'Log app lifecycle events with the route id', 'Code review'),
  hit('DSP-243', 'Route map freezes when a call ends during a turn'),
  hit('DSP-214', 'Driver app drops the route after a phone call', 'In progress'),
  hit('DSP-212', 'Keep the active route when the app goes to the background', 'In progress'),
  hit('QA-17', 'Route test drive on the ring road after a call'),
  hit('ARC-4', 'Old route import from the depot sheets', 'Done'),
];
/** Each refusal the note line says (links design "Linking"). */
const NOTES = [
  $localize`DSP-212 is already linked: blocks.`,
  $localize`Not linked: it would close a loop of blockers (DSP-214, DSP-209, DSP-212).`,
  $localize`Not linked: its chain of blockers is too long to check.`,
  $localize`There is no such issue, or you cannot see it.`,
  $localize`You cannot change both of these issues.`,
  $localize`Depot floor is archived: its issues cannot be linked.`,
  $localize`DSP-214: this issue.`,
];

/** The issue page's "Linked issues" section (links plan task 2.8) in its states, with invented results given as inputs, so it makes no request: every group with a cross-project row and one whose other end is archived; many links; none, for a Member; the Viewer's view; the picker open with linkable and refused results, and each refusal in its note line; a link row beside an issue list row, for comparison. A row's Remove shows on hover, on focus and always on touch. */
@Component({
  selector: 'app-link-parts',
  imports: [ButtonDirective, IssueList, LinksSection],
  template: `
    <h3 i18n>Every group, a cross-project row, a row of an archived project (no Remove)</h3>
    <app-links-section
      class="few"
      [issue]="issue"
      [links]="few"
      [canLink]="true"
      [projects]="projects"
      [recent]="[]"
      [open]="openFew()"
      (toggled)="openFew.set(!openFew())"
    />

    <h3 i18n>Many links: every one shows, no count</h3>
    <app-links-section
      [issue]="issue"
      [links]="many"
      [canLink]="true"
      [projects]="projects"
      [recent]="[]"
    />

    <h3 i18n>No links, for a Member: the lead and the button, no card</h3>
    <app-links-section
      class="empty"
      [issue]="issue"
      [links]="[]"
      [canLink]="true"
      [projects]="projects"
      [recent]="[]"
      [open]="openEmpty()"
      (toggled)="openEmpty.set(!openEmpty())"
    />

    <h3 i18n>The Viewer's view: the rows, no button and no Remove (with no links, nothing)</h3>
    <app-links-section
      [issue]="issue"
      [links]="few"
      [canLink]="false"
      [projects]="projects"
      [recent]="[]"
    />

    <h3 i18n>
      The picker open: linkable results first, then the refused ones with their reason; each refusal
      in the note line
    </h3>
    <app-links-section
      class="picking"
      [issue]="issue"
      [links]="few.slice(0, 3)"
      [canLink]="true"
      [projects]="projects"
      [recent]="[]"
      [results]="results"
      [open]="true"
      [note]="note()"
    />
    <button type="button" class="next" appButton="line" size="sm" (click)="nextNote()" i18n>
      Next refusal in the note line
    </button>

    <h3 i18n>A link row and an issue list row, for comparison</h3>
    <div class="compare">
      <app-issue-list [items]="compareItems" />
      <app-links-section
        [issue]="issue"
        [links]="few.slice(0, 2)"
        [canLink]="true"
        [projects]="projects"
        [recent]="[]"
      />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    h3 {
      margin: var(--space-24) 0 var(--space-12);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    app-links-section,
    .compare {
      max-inline-size: var(--measure-prose);
    }
    .compare {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
    }
    .next {
      margin-block-start: var(--space-12);
    }
  `,
})
export class LinkParts {
  protected readonly issue = ISSUE;
  protected readonly few = FEW;
  protected readonly many = MANY;
  protected readonly projects = PROJECTS;
  protected readonly results = RESULTS;
  protected readonly compareItems: IssueListItem[] = [
    { ...hit('DSP-212', FEW[0]?.issue.title ?? '', 'In progress'), assignee: ANNA },
    { ...hit('DSP-198', FEW[1]?.issue.title ?? '', 'Done'), assignee: JAN },
  ];
  protected readonly openFew = signal(false);
  protected readonly openEmpty = signal(false);
  private readonly noteAt = signal(0);
  protected readonly note = computed(() => NOTES[this.noteAt() % NOTES.length] ?? null);

  protected nextNote(): void {
    this.noteAt.update((at) => at + 1);
  }
}
