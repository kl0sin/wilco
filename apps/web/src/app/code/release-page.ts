import { Clipboard } from '@angular/cdk/clipboard';
import {
  Component,
  DestroyRef,
  PendingTasks,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import type { CodeRelease, CodeReleaseWarning } from '@wilco/contracts';
import { DescriptionCard } from '../issues/description-card';
import { ProjectsStore } from '../projects/projects.store';
import { mayWork } from '../session/project-role';
import { trackPending } from '../api/pending';
import { announcePolitely } from '../ui/atoms/announce';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { PersonLabel } from '../ui/atoms/person-label';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { NOW } from '../ui/format/now';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { ShareBar } from '../ui/molecules/share-bar';
import { CodeGlyph } from './code-glyph';
import { CodeStore } from './code.store';
import { codeTime, names, readState } from './code-words';
import { ReleaseCustomers } from './release-customers';
import { ReleaseIssues } from './release-issues';
import { ReleaseSuggestion } from './release-suggestion';
import { ahead, riskWords, shipVerb, targetDay, today } from './release-words';
import { shipCommand } from './ship-command';
import { ShipRelease } from './ship-dialog';
import { CommandRegistry } from '../commands/command-registry';

/** The hinted first line of a release's description (design, "The release page"). */
export const LEAD_LINE = $localize`One line on what it brings`;
/** Said once when Escape kept a draft, as on the issue page. */
const KEPT = $localize`The draft is kept. Edit brings it back.`;

/** "Copy as Markdown": `## Dispatch 2.4`, then the description, or the draft when none is written. */
export const releaseMarkdown = (project: string, name: string, text: string): string =>
  `## ${project} ${name}\n\n${text.trim()}\n`;

/**
 * A release (release planning design, "The release page"): the issue's reading layout, centred within the reading width (the agreed second width) at 1920. The key line "Release of Dispatch", the name as the title; its state ("Next release" or "Planned" with the target and the risk word; "Open, ships to production" with the orange dot; "Shipped Mon 16:10"), the share bar, "Cut 2.5" or "Ship 2.5" in the accent on the next release, "Copy as Markdown" and "Compare" once cut. Details: Name and Target in place while planned (Enter keeps, Escape leaves; a rename follows the release to its new address), Planned by, Target set, Cut from and Ships to; once cut, the cut's rows. The main column: the description ("Draft from the issues", "Copy line for assistant"), the customers it names (`app-release-customers`, solved-when-shipped design), the code's suggestions (by environments), the warnings, then the Issues grouped by status category (`app-release-issues`). A project Member or Admin plans and writes; everyone who reads the project reads it.
 */
@Component({
  selector: 'app-release-page',
  host: { class: 'wl-release-page' },
  imports: [
    ButtonDirective,
    CodeGlyph,
    DescriptionCard,
    Icon,
    IssueKey,
    LinkDirective,
    Page,
    PageHeader,
    PageState,
    PersonLabel,
    ReleaseCustomers,
    ReleaseIssues,
    ReleaseSuggestion,
    RouterLink,
    ShareBar,
    StatusGlyph,
  ],
  templateUrl: './release-page.html',
  styleUrls: ['./release-rows.css', './release-page.css'],
})
export class ReleasePage {
  readonly key = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['key'] as string)),
    { requireSync: true },
  );
  readonly name = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['name'] as string)),
    { requireSync: true },
  );
  protected readonly code = inject(CodeStore);
  private readonly projects = inject(ProjectsStore);
  private readonly clipboard = inject(Clipboard);
  private readonly toasts = inject(ToastService);
  private readonly tasks = inject(PendingTasks);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly state = signal<'loading' | 'ready' | 'failed' | 'missing'>('loading');
  protected readonly release = computed(() => this.code.release(this.key(), this.name()));
  protected readonly projectName = computed(
    () => this.projects.projects()?.find((one) => one.key === this.key())?.name ?? this.key(),
  );
  /** Customer Service on in this project: a line under Issues says how a customer's request joins. */
  protected readonly customerService = computed(
    () => !!this.projects.projects()?.find((one) => one.key === this.key())?.customerService,
  );
  protected readonly mayWrite = computed(() =>
    mayWork(this.projects.projects()?.find((one) => one.key === this.key())),
  );
  /** The issues' draft, read while no description is written: "Copy as Markdown" copies it in the click itself. */
  private readonly drafted = signal<string | null>(null);
  protected readonly editing = signal(false);
  protected readonly text = signal('');
  protected readonly lead = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly drafting = signal(false);
  /** What Escape closed, waiting for Edit or E (as the issue's description does): "Draft kept" beside Edit; only Cancel throws the text away. */
  protected readonly kept = signal<string | null>(null);
  protected readonly restored = signal(false);
  private readonly card = viewChild(DescriptionCard);
  private readonly injector = inject(Injector);
  protected readonly leadLine = LEAD_LINE;
  private readonly router = inject(Router);
  private readonly shipper = inject(ShipRelease);
  protected readonly list = computed(() => this.code.releases(this.key()));
  /** The project's planned releases, next first: the row menu's Move to and the adder's words. */
  protected readonly planned = computed(() => {
    const list = this.list();
    return list ? [list.next, ...list.later] : [];
  });
  /** Ship or Cut shows on the next release while it takes something and nothing is open. */
  protected readonly mayShip = computed(() => {
    const list = this.list();
    return this.mayWrite() && !!this.release()?.next && !!list && list.takes && list.open === null;
  });
  /** By environments, where Cut would be while nothing in the next release is on `cutFrom` yet: "No Cut yet: nothing in 1.1 is on staging." */
  protected readonly noCut = computed(() => {
    const list = this.list();
    return (
      this.mayWrite() && !!this.release()?.next && !!list?.cutFrom && !list.takes && !list.open
    );
  });
  /** Pending suggestions, to this release and for its issues to another. */
  protected readonly pending = computed(() =>
    (this.release()?.suggestions ?? []).filter((one) => one.answer === null),
  );
  /** Details' Name or Target in place: Enter keeps, Escape leaves. */
  protected readonly changing = signal<'name' | 'target' | null>(null);

  constructor() {
    inject(CommandRegistry).provide(
      computed(() => {
        const ship = shipCommand(
          this.key(),
          this.list(),
          this.mayWrite(),
          this.shipper,
          this.customerService(),
        );
        return { verbs: ship ? [ship] : [] };
      }),
      inject(DestroyRef),
    );
    effect(() => {
      const key = this.key();
      const name = this.name();
      untracked(() => {
        this.editing.set(false);
        this.kept.set(null);
        this.drafted.set(null);
        this.changing.set(null);
        void this.projects.ensure();
        void this.code.loadReleases(key);
        void this.load(key, name);
      });
    });
  }

  /** The release, then the draft while no description is written (one pending task, so a stable page has both). */
  protected load(key = this.key(), name = this.name()): Promise<void> {
    if (!this.release()) this.state.set('loading');
    return trackPending(this.tasks, async () => {
      const status = await this.code.loadRelease(key, name);
      if (key !== this.key() || name !== this.name()) return;
      this.state.set(readState(status, !!this.release()));
      // After a rename, focus goes back to the Name value once the new address has read the release.
      if (this.renamed) {
        this.renamed = false;
        this.refocus('name');
      }
      if (this.release()?.description === '') this.drafted.set(await this.code.draft(key, name));
    });
  }

  protected time(iso: string): string {
    return codeTime(new Date(iso), this.now(), this.locale);
  }

  protected short(sha: string): string {
    return sha.slice(0, 7);
  }

  protected warningTitle(kind: CodeReleaseWarning['kind'], release: CodeRelease): string {
    return kind === 'done_pull_request_open'
      ? $localize`Done, but its pull request is still open`
      : $localize`On ${release.shipsTo?.name ?? ''}:environment:, but not Done`;
  }

  /** "#N waits for Maja W.", "#N is still open", or the status's name. */
  protected why(issue: CodeReleaseWarning['issues'][number]): string {
    const pr = issue.pullRequest;
    if (!pr) return issue.status.name;
    return pr.waitingFor.length
      ? $localize`#${pr.number}:number: waits for ${names(pr.waitingFor, this.locale)}:names:`
      : $localize`#${pr.number}:number: is still open`;
  }

  protected day(iso: string): string {
    return targetDay(iso, this.locale);
  }

  protected ahead(iso: string): string {
    return ahead(iso, this.now());
  }

  /** "Mon 30 Nov": the viewer's day of a time. */
  protected dayOf(at: string): string {
    return targetDay(today(new Date(at)), this.locale);
  }

  protected risk(release: CodeRelease): string | null {
    return riskWords(release.next, release.target, release.counts, this.now());
  }

  protected verb(release: CodeRelease): string {
    return shipVerb(release.cutFrom ? 'environments' : 'done', release.name);
  }

  /** The dialog's own action shows busy, and one dialog opens at a time (`ShipRelease`): this button stays as it is. */
  protected ship(button: HTMLElement): void {
    void this.shipper.ask(this.key(), button, this.customerService());
  }

  /** Enter keeps the name or target typed; a rename follows the release to its new address (the old one answers 404). */
  protected async change(field: 'name' | 'target', event: Event): Promise<void> {
    const value = (event.target as HTMLInputElement).value.trim();
    const release = this.release();
    if (this.changing() !== field) return;
    this.refocus(field);
    if (!release) return;
    if (field === 'name' ? !value || value === release.name : (value || null) === release.target)
      return;
    const outcome = await this.code.change(
      this.key(),
      release.name,
      field === 'name' ? { name: value } : { target: value || null },
    );
    if (outcome.ok) {
      if (outcome.value.name !== release.name) {
        this.renamed = true;
        await this.router.navigate(['/projects', this.key(), 'releases', outcome.value.name]);
        this.toasts.show($localize`Renamed to ${outcome.value.name}:name:.`, 'done');
      }
      return;
    }
    this.toasts.show(
      outcome.reason === 'refused' && outcome.code === 'release_name_taken'
        ? $localize`A release has this name already.`
        : outcome.reason === 'refused' && outcome.code === 'release_not_planned'
          ? $localize`Only a planned release changes its name or target.`
          : outcome.reason === 'invalid' && outcome.fields['name'] === 'reserved'
            ? $localize`next and none are not release names.`
            : outcome.reason === 'invalid'
              ? $localize`A name has letters, digits, . _ - only.`
              : $localize`The release was not changed. Try again.`,
    );
  }

  protected edits(field: 'name' | 'target'): void {
    this.changing.set(field);
    afterNextRender(
      () => document.querySelector<HTMLInputElement>(`.wl-release-page .value-in`)?.focus(),
      { injector: this.injector },
    );
  }

  /** Escape leaves the field as it was. */
  protected leave(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.refocus(this.changing() ?? 'name');
  }

  private renamed = false;

  /** The field closes and focus goes back to its value, which Enter or Escape took away. */
  private refocus(field: 'name' | 'target'): void {
    this.changing.set(null);
    afterNextRender(
      () =>
        document
          .querySelector<HTMLElement>(`.wl-release-page .value-btn[data-field="${field}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  /** "Copy line for assistant": wilco has no model of its own. */
  protected copyLine(release: CodeRelease): void {
    const line = $localize`Write the release notes for ${this.projectName()}:project: ${release.name}:name: from its issues in wilco.`;
    if (this.clipboard.copy(line)) this.toasts.show($localize`Copied: “${line}:line:”`, 'done');
    else this.toasts.show($localize`The line could not be copied. Try again.`);
  }

  /** "Draft from the issues": the editor with the draft under the hinted first line, the caret in it. */
  protected async draft(): Promise<void> {
    if (this.drafting()) return;
    this.drafting.set(true);
    const draft = this.drafted() ?? (await this.code.draft(this.key(), this.name()));
    this.drafting.set(false);
    if (draft === null) {
      this.toasts.show($localize`The draft could not be read. Try again.`);
      return;
    }
    this.open(draft);
  }

  /** Edit: the draft Escape kept, else the description as written, or only the hinted line when none is. */
  protected edit(): void {
    const kept = this.kept();
    this.open(kept ?? this.release()?.description ?? '', kept !== null);
  }

  private open(text: string, restored = false): void {
    this.kept.set(null);
    this.restored.set(restored);
    this.lead.set(text === '' || text === this.drafted() ? LEAD_LINE : null);
    this.text.set(text);
    this.editing.set(true);
    afterNextRender(() => this.card()?.focusField(), { injector: this.injector });
  }

  /** Escape: the editor closes keeping what it holds unless it is the description as written; said once, focus on Edit. */
  protected keep(): void {
    const text = this.text();
    this.kept.set(text === (this.release()?.description ?? '') ? null : text);
    if (this.kept() !== null) announcePolitely(this.injector, KEPT, () => this.kept() !== null);
    this.close();
  }

  /** Cancel, or a save that landed: what the editor held is gone. */
  protected close(): void {
    this.editing.set(false);
    afterNextRender(() => this.card()?.focus(), { injector: this.injector });
  }

  protected async save(): Promise<void> {
    const release = this.release();
    if (!release || this.saving()) return;
    this.saving.set(true);
    const outcome = await this.code.saveDescription(
      this.key(),
      release.name,
      this.text().replace(/^\s+/, ''),
    );
    this.saving.set(false);
    if (outcome.ok) {
      this.close();
      this.toasts.show($localize`Saved the description of ${release.name}:name:`, 'done');
      return;
    }
    this.toasts.show(
      outcome.reason === 'conflict'
        ? $localize`Someone changed this release meanwhile: it was read again. Copy what you wrote and try again.`
        : outcome.reason === 'forbidden'
          ? $localize`You can no longer do this. Your role may have changed.`
          : $localize`The description was not saved. Try again.`,
    );
  }

  /** Written in the click itself (no await), as every copy of the app. */
  protected copy(release: CodeRelease): void {
    const text = release.description || this.drafted() || '';
    if (this.clipboard.copy(releaseMarkdown(this.projectName(), release.name, text)))
      this.toasts.show($localize`Copied ${release.name}:name: as Markdown`, 'done');
    else this.toasts.show($localize`The notes could not be copied. Try again.`);
  }
}
