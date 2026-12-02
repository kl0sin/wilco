import { Clipboard } from '@angular/cdk/clipboard';
import {
  Component,
  PendingTasks,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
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
import { CodeGlyph } from './code-glyph';
import { CodeStore } from './code.store';
import { codeTime, names, readState } from './code-words';
import { WhereCard } from './where-card';

/** The hinted first line of a release's description (design, "The release page"). */
export const LEAD_LINE = $localize`One line on what it brings`;
/** Said once when Escape kept a draft, as on the issue page. */
const KEPT = $localize`The draft is kept. Edit brings it back.`;

/** "Copy as Markdown": `## Dispatch 2.4`, then the description, or the draft when none is written. */
export const releaseMarkdown = (project: string, name: string, text: string): string =>
  `## ${project} ${name}\n\n${text.trim()}\n`;

/**
 * A release (code-and-releases design, "The release page"; round 2's `releaseView2`): the issue's reading layout. The key line "Release of Dispatch", the name as the title; its state ("Open, ships to production" with the orange dot, or "Shipped Mon 16:10"), "Copy as Markdown" and "Compare 2.3.1…2.4" (out to GitHub). Details: the environment it ships to, when and by whom it was cut, its range. The main column: the description in the issue's description card and editor ("Draft from the issues" fills the editor with the issues' titles under New and Fixes below a hinted first line; Edit on an empty one opens only that line), the warnings first ("Before it ships", "Still to settle"), then the issues under New and Fixes, each with where it has reached (the hover card). A project Member or Admin writes the description; everyone who reads the project reads it.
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
    RouterLink,
    StatusGlyph,
    WhereCard,
  ],
  templateUrl: './release-page.html',
  styleUrls: ['./release-rows.css', './release-page.css'],
})
export class ReleasePage {
  readonly key = input.required<string>();
  readonly name = input.required<string>();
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
  protected readonly groups = computed(() => {
    const issues = this.release()?.issues ?? [];
    return [
      { title: $localize`New`, issues: issues.filter((one) => one.section === 'new') },
      { title: $localize`Fixes`, issues: issues.filter((one) => one.section === 'fixes') },
    ].filter((group) => group.issues.length);
  });

  constructor() {
    effect(() => {
      const key = this.key();
      const name = this.name();
      untracked(() => {
        this.editing.set(false);
        this.kept.set(null);
        this.drafted.set(null);
        void this.projects.ensure();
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
      if (this.release()?.description === '') this.drafted.set(await this.code.draft(key, name));
    });
  }

  protected time(iso: string): string {
    return codeTime(new Date(iso), this.now(), this.locale);
  }

  /** "on staging": the furthest environment an issue of the release reached. */
  protected onWords(where: string): string {
    return $localize`on ${where}:environment:`;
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
