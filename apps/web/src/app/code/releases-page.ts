import {
  Component,
  PendingTasks,
  LOCALE_ID,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import type { CodeReleaseRow } from '@wilco/contracts';
import { ProjectsStore } from '../projects/projects.store';
import { mayWork } from '../session/project-role';
import { trackPending } from '../api/pending';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { NOW } from '../ui/format/now';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { CodeStore } from './code.store';
import { codeTime, readState } from './code-words';
import { WhereCard } from './where-card';

/** The cut's 409 codes in words (`codeRefusalSchema`); the design names none of these, so they are this page's. */
export const CUT_REFUSED: Readonly<Record<string, string>> = {
  release_open: $localize`A release is open already: it ships first.`,
  nothing_to_cut: $localize`Nothing waits to be cut.`,
  release_name_taken: $localize`A release has this name already.`,
};

/**
 * A project's Releases (code-and-releases design, "Releases"; round 2's `releasesView2`): "Next release", what a cut would take (on the environment a cut is taken from, not on the one it ships to), with "Cut release" in the accent at its heading's end while nothing is open and something waits, or "Next release 2.4 · open" once cut; then one section per environment before that one ("On dev", what is not on the next one yet); then every release as rows, newest first: the name large, the description's first line, its state in words and when. No counts anywhere. Every issue's arrival time opens the shared hover card. With fewer than two environments the project releases by Done (design, "Releases without environments"): "Next release" lists the issues Done since the newest release with when each was Done in plain words, no "On dev", and one quiet line points to Settings › Code and environments; never a block.
 */
@Component({
  selector: 'app-releases-page',
  host: { class: 'wl-releases-page' },
  imports: [
    ButtonDirective,
    IssueKey,
    LinkDirective,
    NgTemplateOutlet,
    Page,
    PageHeader,
    PageState,
    RouterLink,
    StatusGlyph,
    WhereCard,
  ],
  templateUrl: './releases-page.html',
  styleUrls: ['./release-rows.css', './releases-page.css'],
})
export class ReleasesPage {
  readonly key = input.required<string>();
  protected readonly code = inject(CodeStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly tasks = inject(PendingTasks);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly state = signal<'loading' | 'ready' | 'failed' | 'missing'>('loading');
  protected readonly data = computed(() => this.code.releases(this.key()));
  protected readonly cutting = signal(false);
  private readonly projects = inject(ProjectsStore);
  /** A project Member or Admin cuts; a Viewer reads. */
  protected readonly mayCut = computed(() =>
    mayWork(this.projects.projects()?.find((one) => one.key === this.key())),
  );
  /** "Not on staging yet" for each earlier environment: the one after it. */
  protected readonly earlier = computed(() => {
    const data = this.data();
    if (!data?.cutFrom) return [];
    return data.earlier.map((one, i) => ({
      ...one,
      next: i === 0 ? data.cutFrom!.name : data.earlier[i - 1]!.environment.name,
    }));
  });

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        void this.projects.ensure();
        void this.load(key);
      });
    });
  }

  protected async load(key = this.key()): Promise<void> {
    if (!this.data()) this.state.set('loading');
    const status = await this.code.loadReleases(key);
    if (key === this.key()) this.state.set(readState(status, !!this.data()));
  }

  /** "Production has all of staging.": an environment's name at a sentence's start. */
  protected cap(name: string): string {
    return name.charAt(0).toLocaleUpperCase(this.locale) + name.slice(1);
  }

  protected time(iso: string): string {
    return codeTime(new Date(iso), this.now(), this.locale);
  }

  /** "cut yesterday 16:00" or "Mon 16:10". */
  protected when(row: CodeReleaseRow): string {
    return row.state === 'open'
      ? $localize`cut ${this.time(row.cutAt)}:time:`
      : this.time(row.shippedAt ?? row.cutAt);
  }

  /** Cuts at once, opens the new release's page and says where it was cut from. */
  protected cut(): Promise<void> {
    return this.cutting() ? Promise.resolve() : trackPending(this.tasks, () => this.cutNow());
  }

  private async cutNow(): Promise<void> {
    const key = this.key();
    this.cutting.set(true);
    const outcome = await this.code.cut(key);
    this.cutting.set(false);
    if (outcome.ok) {
      const { name, toBranch } = outcome.release;
      await this.router.navigate(['/projects', key, 'releases', name]);
      if (toBranch === null)
        this.toasts.show($localize`Cut ${name}:name: from the Done issues`, 'done');
      else
        this.toasts.show($localize`Cut ${name}:name: from`, 'done', undefined, undefined, toBranch);
      return;
    }
    this.toasts.show(
      outcome.reason === 'refused'
        ? (CUT_REFUSED[outcome.code] ?? $localize`The release was not cut. Try again.`)
        : outcome.reason === 'forbidden'
          ? $localize`You can no longer do this. Your role may have changed.`
          : $localize`The release was not cut. Try again.`,
    );
  }
}
