import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import type { ProjectDetail } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { lanesOf } from '../issues/board';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '../ui/atoms/button';
import { LinkDirective } from '../ui/atoms/link';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { SaveBar } from '../ui/molecules/save-bar';
import { StatusFlow } from '../ui/molecules/status-flow';
import { CONFLICT, refocusInSettings, refusalText, reloaded } from './refusals';
import { SettingsStore } from './settings.store';
import { TransitionList } from './transition-list';
import { askToLeave, warnBeforeUnload, type HasDraft } from './unsaved';
import {
  draftOf,
  everyMove,
  rebase,
  sameDraft,
  targetsOf,
  type WorkflowDraft,
} from './workflow-draft';

/** A project's workflow (settings-workflow frames 01 to 12; plan M7 decisions 11, 31): the statuses in order on top, then per target status where issues may come from, edited as a draft with the save bar. "Allow every move" asks, then sets every target to any status in the draft. Save sends every active status once (`PUT /workflow`). The draft keeps `base`, the stored workflow it was made from: on every new settings while dirty it rebases (the targets the person changed keep their sources, minus statuses that are gone; every other target, and every new status, takes the stored one), so Save never undoes another Admin's change; while clean it follows the settings. Leaving with changes asks. Read-only for a Member or Viewer and for an archived project. */
@Component({
  selector: 'app-workflow-section',
  imports: [ButtonDirective, LinkDirective, RouterLink, SaveBar, StatusFlow, TransitionList],
  template: `
    <section aria-labelledby="settings-workflow-heading">
      <h2 id="settings-workflow-heading" class="wl-heading-section" i18n>Workflow</h2>
      @if (store.project(); as project) {
        <p class="lead" i18n>
          Each status says where issues may come from. Moves not listed here are not offered.
        </p>
        <!-- Code rules move issues through this workflow too (code rules design, decision 1). -->
        <p class="rules-line">
          <a
            appLink
            [routerLink]="['/projects', project.key, 'settings', 'code']"
            [fragment]="'rules'"
            i18n
            >Rules in Code and environments can move issues too.</a
          >
        </p>
        @if (store.editable()) {
          <button type="button" appButton class="every" data-every (click)="allowEvery()" i18n>
            Allow every move
          </button>
        }
        <div class="wl-card order">
          <span class="in-order" i18n>In order</span>
          <app-status-flow [statuses]="inOrder()" [arrows]="true" />
        </div>
        <app-transition-list
          [statuses]="inOrder()"
          [draft]="draft()"
          (draftChange)="edit($event)"
          [disabled]="!store.editable()"
        />
        @if (store.editable()) {
          <app-save-bar
            [dirty]="dirty()"
            [busy]="store.busy().has('workflow')"
            [saved]="saved()"
            (save)="save()"
            (discard)="discard()"
          />
        }
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    h2 {
      margin: 0;
    }
    .rules-line {
      margin: calc(var(--space-12) * -1) 0 var(--space-16);
      font-size: var(--fs-small);
    }
    .lead {
      margin: var(--space-4) 0 var(--space-12);
      color: var(--text2);
    }
    .every {
      margin-block-end: var(--space-16);
    }
    /* The label on the flow's first line (frame 01). */
    .order {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-8) var(--space-10);
      margin-block-end: var(--space-16);
      padding: var(--space-14) var(--space-16);
    }
    .in-order {
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    app-status-flow {
      flex: 1 1 0;
      min-inline-size: 0;
    }
  `,
})
export class WorkflowSection implements HasDraft {
  protected readonly store = inject(SettingsStore);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The stored workflow the draft was made from. */
  private readonly base = signal<WorkflowDraft>(new Map());
  protected readonly draft = signal<WorkflowDraft>(new Map());
  protected readonly saved = signal(false);
  /** The statuses as the board stands them (`lanesOf`): the open ones, then the done ones, each in the project's order, so a status added after Closed is drawn before Done here too (flow scan 2026-12-18). */
  protected readonly inOrder = computed(() => {
    const project = this.store.project();
    if (!project) return [];
    const { open, done } = lanesOf(project);
    return [...open, ...done];
  });
  readonly dirty = computed(() => !sameDraft(this.draft(), this.base()));

  constructor() {
    // Every answer and every reload: a clean draft follows the settings, a dirty one rebases on them.
    effect(() => {
      const project = this.store.project();
      if (project) untracked(() => this.follow(project));
    });
    warnBeforeUnload(this.dirty);
  }

  canLeave(): boolean | Promise<boolean> {
    return askToLeave(this.confirm, this.dirty(), this.store.busy().has('workflow'));
  }

  protected edit(draft: WorkflowDraft): void {
    this.draft.set(draft);
    this.saved.set(false);
  }

  /** Decision 11: every target from any status, in the draft; nothing is sent before Save. */
  protected async allowEvery(): Promise<void> {
    const project = this.store.project();
    if (!project) return;
    const yes = await this.confirm.confirm({
      heading: $localize`Allow every move?`,
      body: $localize`Every status can then be reached from every other.`,
      action: $localize`Allow every move`,
      tone: 'default',
    });
    if (yes) this.edit(everyMove(project.statuses));
  }

  protected async save(): Promise<void> {
    const project = this.store.project();
    if (!project || !this.dirty() || this.store.busy().size > 0) return;
    const outcome = await this.store.send('workflow', 'put', '/workflow', {
      targets: targetsOf(project.statuses, this.draft()),
    });
    if (outcome.ok) {
      // A conflict said before this save is answered now.
      if (this.toasts.message() === CONFLICT) this.toasts.dismiss();
      this.saved.set(true);
      return;
    }
    const text = refusalText(outcome, {
      failed: $localize`The workflow was not saved. Try again.`,
      gone: $localize`A status in it is gone. Check the workflow and save again.`,
    });
    if (text) this.toasts.show(text);
    if (reloaded(outcome)) refocusInSettings(this.injector, this.host);
  }

  protected discard(): void {
    const project = this.store.project();
    if (project) this.base.set(draftOf(project.statuses, project.transitions));
    this.draft.set(this.base());
    this.saved.set(false);
    // The save bar and its Discard are gone: focus goes to the section's first control.
    afterNextRender(() => this.host.querySelector<HTMLElement>('[data-every]')?.focus(), {
      injector: this.injector,
    });
  }

  private follow(project: ProjectDetail): void {
    const stored = draftOf(project.statuses, project.transitions);
    this.draft.set(
      this.dirty() ? rebase(project.statuses, this.base(), this.draft(), stored) : stored,
    );
    this.base.set(stored);
  }
}
