import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import type { CodeReleaseMode, CodeReleaseRow, CodeReleaseSummary } from '@wilco/contracts';
import { ProjectsStore } from '../projects/projects.store';
import { mayWork } from '../session/project-role';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { NOW } from '../ui/format/now';
import { Page } from '../ui/layout/page';
import { FormField } from '../ui/molecules/form-field';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { EmptyState } from '../ui/molecules/empty-state';
import { ShareBar } from '../ui/molecules/share-bar';
import { CodeStore } from './code.store';
import { codeTime, readState } from './code-words';
import { ahead, nextReleaseName, riskWords, shipVerb, targetDay } from './release-words';
import { shipCommand } from './ship-command';
import { ShipRelease } from './ship-dialog';
import { CommandRegistry } from '../commands/command-registry';
import { WhereCard } from './where-card';

/** The plan's refusals in words (design, "Words the prototype does not draw"). */
const PLAN_REFUSED: Readonly<Record<string, string>> = {
  release_name_taken: $localize`A release has this name already.`,
};
const RESERVED = $localize`next and none are not release names.`;
const NAME_INVALID = $localize`A name has letters, digits, . _ - only.`;

/**
 * A project's Releases (release planning design, "The Releases page"): two panes on the Backlog's grid from 900 px (the sheet's whole width at 1920, no cap): Next release as one card (the name large, the description's first line, the target or the risk word, the share bar, and for those who may plan the accent "Ship 2.5" by Done or "Cut 2.5" by environments while it takes something, else "Cut 2.5 once 2.4 has shipped"), then each environment before the one a cut is taken from ("On dev", a planned issue says "in 2.5"), then Every release (the state and time at the row's end from 640); beside them Later releases with "Plan a later release" (a name by the rule and an optional target, in place). Stacked below 900 in the prototype's order. No counts anywhere. By Done one quiet line points to Settings › Code and environments.
 */
@Component({
  selector: 'app-releases-page',
  host: { class: 'wl-releases-page' },
  imports: [
    ButtonDirective,
    FormField,
    Icon,
    InputDirective,
    IssueKey,
    LinkDirective,
    NgTemplateOutlet,
    Page,
    PageHeader,
    PageState,
    EmptyState,
    RouterLink,
    ShareBar,
    StatusGlyph,
    WhereCard,
  ],
  templateUrl: './releases-page.html',
  styleUrls: ['./release-rows.css', './releases-page.css'],
})
export class ReleasesPage {
  readonly key = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['key'] as string)),
    { requireSync: true },
  );
  protected readonly code = inject(CodeStore);
  private readonly toasts = inject(ToastService);
  private readonly shipper = inject(ShipRelease);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly state = signal<'loading' | 'ready' | 'failed' | 'missing'>('loading');
  protected readonly data = computed(() => this.code.releases(this.key()));
  protected readonly planning = signal(false);
  /** A new project's Releases, by Done (empty-states take A): the next release has no issue, no words and no target, nothing is planned after it, nothing was cut or shipped, and no later release is being planned. */
  protected readonly fresh = computed(() => {
    const data = this.data();
    if (!data || data.mode !== 'done' || this.planning()) return false;
    const { next } = data;
    return (
      next.counts.todo + next.counts.inProgress + next.counts.done === 0 &&
      next.firstLine === null &&
      next.target === null &&
      data.later.length === 0 &&
      data.releases.length === 0
    );
  });
  protected readonly nextHeading = (name: string) => $localize`${name}:name: is next`;
  protected readonly nextLead = (name: string) =>
    this.customerService()
      ? $localize`Issues join ${name}:name: when they are Done. A customer’s request joins when code names it or someone plans it. Ship it when it is ready.`
      : $localize`Issues join ${name}:name: when they are Done. Ship it when it is ready.`;
  protected readonly saving = signal(false);
  protected readonly nameError = signal<string | null>(null);
  private readonly projects = inject(ProjectsStore);
  protected readonly projectName = computed(
    () => this.projects.projects()?.find((one) => one.key === this.key())?.name ?? this.key(),
  );
  /** Customer Service on: a customer's request joins by code or plan, not by Done alone (solved-when-shipped design). */
  private readonly customerService = computed(
    () => !!this.projects.projects()?.find((one) => one.key === this.key())?.customerService,
  );
  /** A project Member or Admin plans and ships; a Viewer reads. */
  protected readonly mayPlan = computed(() =>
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
  /** The name "Plan a later release" proposes: the rule's after the newest planned release, skipping taken names. */
  protected readonly freshName = computed(() => {
    const data = this.data();
    if (!data) return '';
    const planned = [data.next, ...data.later].map((one) => one.name);
    return nextReleaseName(planned.at(-1), [...planned, ...data.releases.map((one) => one.name)]);
  });

  constructor() {
    inject(CommandRegistry).provide(
      computed(() => {
        const ship = shipCommand(
          this.key(),
          this.data(),
          this.mayPlan(),
          this.shipper,
          this.customerService(),
        );
        return { verbs: ship ? [ship] : [] };
      }),
      inject(DestroyRef),
    );
    effect(() => {
      const key = this.key();
      untracked(() => {
        this.planning.set(false);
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

  protected day(iso: string): string {
    return targetDay(iso, this.locale);
  }

  protected ahead(iso: string): string {
    return ahead(iso, this.now());
  }

  protected riskOf(one: CodeReleaseSummary, next: boolean): string | null {
    return riskWords(next, one.target, one.counts, this.now());
  }

  protected verb(mode: CodeReleaseMode, name: string): string {
    return shipVerb(mode, name);
  }

  /** One open release at a time (by environments): "Cut 2.6 once 2.5 has shipped". */
  protected waitWords(mode: CodeReleaseMode, name: string, open: string): string {
    return mode === 'done'
      ? $localize`Ship ${name}:name: once ${open}:open: has shipped`
      : $localize`Cut ${name}:name: once ${open}:open: has shipped`;
  }

  /** "cut yesterday 16:00" or "Mon 16:10". */
  protected when(row: CodeReleaseRow): string {
    return row.state === 'open'
      ? $localize`cut ${this.time(row.cutAt)}:time:`
      : this.time(row.shippedAt ?? row.cutAt);
  }

  /** The dialog's own action shows busy, and one dialog opens at a time (`ShipRelease`): this button stays as it is. */
  protected shipNext(button: HTMLElement): void {
    void this.shipper.ask(this.key(), button, this.customerService());
  }

  /** Opens the plan form in Later releases; focus goes to its name, since the way that opened it is gone (the pane's button, or the new project's stage). */
  protected openPlan(): void {
    this.nameError.set(null);
    this.planning.set(true);
    afterNextRender(
      () => this.host.querySelector<HTMLInputElement>('form.plan input[name="name"]')?.focus(),
      { injector: this.injector },
    );
  }

  /** "Plan 2.8": the name as typed (the rule's when left as proposed) and the target, if any; "Planned 2.8." with no Undo (a planned release is not deleted). */
  protected async plan(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.saving()) return;
    const form = new FormData(event.target as HTMLFormElement);
    const name = String(form.get('name') ?? '').trim();
    const target = String(form.get('target') ?? '') || null;
    if (!name || !/^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$/.test(name)) {
      this.nameError.set(NAME_INVALID);
      return;
    }
    this.saving.set(true);
    const outcome = await this.code.plan(this.key(), { name, target });
    this.saving.set(false);
    if (outcome.ok) {
      this.planning.set(false);
      this.toasts.show($localize`Planned ${outcome.value.name}:name:.`, 'done');
      return;
    }
    if (outcome.reason === 'invalid' && outcome.fields['name'] === 'reserved')
      this.nameError.set(RESERVED);
    else if (outcome.reason === 'invalid') this.nameError.set(NAME_INVALID);
    else if (outcome.reason === 'refused' && PLAN_REFUSED[outcome.code])
      this.nameError.set(PLAN_REFUSED[outcome.code]!);
    else
      this.toasts.show(
        outcome.reason === 'forbidden'
          ? $localize`You can no longer do this. Your role may have changed.`
          : $localize`The release was not planned. Try again.`,
      );
  }
}
