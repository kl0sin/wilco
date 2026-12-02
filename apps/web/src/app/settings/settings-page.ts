import {
  Component,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { Router, RouterLink, RouterOutlet, isActive } from '@angular/router';
import { CODE_BRANCH_PREFIX_DEFAULT, branchName } from '@wilco/contracts';
import { CodeStore } from '../code/code.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { ProjectTile } from '../ui/atoms/project-tile';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { reordering } from '../ui/atoms/reorder-motion';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { Split } from '../ui/layout/split';
import { Banner } from '../ui/molecules/banner';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { SettingsNav } from './settings-nav';
import { SettingsStore } from './settings.store';

/** A project's settings (settings-general frames 01 and 11 to 17, 22): the header (the project tile, the crumb back to its issues and the h1 "Settings"), the archived banner with Unarchive for an Admin, then the nav column and the section in a split with an aside: beside General the preview of the project as others see it, which General's draft feeds through the store as one types; beside the other sections the "What settings change" note. A container: it provides `SettingsStore` to the sections its outlet shows, loads it when the key changes, and shows loading, failed (Try again) and missing. Members and Viewers read every section but Deleted issues, which the nav offers to Admins only; the lead tells them why nothing can be changed (decision 36). */
@Component({
  selector: 'app-settings-page',
  imports: [
    RouterLink,
    RouterOutlet,
    Banner,
    ButtonDirective,
    Icon,
    LinkDirective,
    ProjectTile,
    Page,
    Split,
    PageHeader,
    PageState,
    SettingsNav,
  ],
  providers: [SettingsStore],
  templateUrl: './settings-page.html',
  styles: `
    :host {
    }
    .crumb-wait {
      inline-size: var(--space-72);
      block-size: var(--space-14);
    }
    /* The section tabs under the header, the section and its aside under them (d-beacon-signal settings.html). */
    .grid {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
    }
    aside {
      padding-block-start: var(--space-6);
    }
    aside h2 {
      margin: 0 0 var(--space-8);
    }
    aside p {
      margin: 0;
      color: var(--text2);
    }
    aside .next {
      margin-block-start: var(--space-12);
    }
    aside .quiet {
      color: var(--text3);
    }
    aside .mono {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-sm);
      overflow-wrap: anywhere;
    }
    /* The preview card (d-beacon-signal settings.html): the tile with the name and key, the description, and who sees it under a hairline. */
    .preview {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      padding: var(--space-16);
    }
    .top {
      display: flex;
      align-items: center;
      gap: var(--space-12);
      min-inline-size: 0;
    }
    .names {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
    }
    .name {
      overflow-wrap: anywhere;
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
    }
    .key {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-sm);
      line-height: var(--lh-mono-sm);
      letter-spacing: var(--tracking-key);
      color: var(--text3);
    }
    .description {
      overflow-wrap: anywhere;
    }
    aside .meta {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      padding-block-start: var(--space-12);
      box-shadow: var(--divider);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    aside .foot {
      margin-block-start: var(--space-12);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    /* The archived banner (settings-general frame 11), 24 above the nav and the section. */
    .archived {
      margin-block-end: var(--space-24);
    }
    /* Loading (frame 15): the nav and three fields as skeletons, in sight after the wait. */
    .nav-wait {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-20);
      padding: var(--space-14) var(--space-2);
    }
    .bar {
      inline-size: var(--wait-width);
      block-size: var(--space-12);
    }
    .form-wait {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      max-inline-size: calc(100% - var(--aside-width) - var(--space-32));
      padding: var(--space-28);
    }
    .label-wait {
      inline-size: var(--space-48);
      block-size: var(--space-12);
    }
    .field-wait {
      block-size: var(--control-xl);
      margin-block-end: var(--space-16);
      border-radius: var(--radius-field);
    }
    @media (width < 900px) {
      .form-wait {
        max-inline-size: none;
      }
    }
    @media (width < 640px) {
      .grid {
        gap: var(--space-20);
      }
      .form-wait {
        padding: var(--space-20) var(--space-16);
      }
    }
  `,
})
export class SettingsPage {
  protected readonly store = inject(SettingsStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly retry = new Retry();

  /** The project's key in the address. */
  readonly key = input.required<string>();

  protected readonly readOnlyLead = $localize`Only project Admins can change these settings.`;
  /** The skeleton nav's bars, as wide as the section names roughly are. */
  protected readonly navWait = ['55%', '65%', '50%', '58%', '45%', '62%'];
  /** The sections, in the order a person meets them (settings-general frame 01); Deleted issues last, for the project's Admins only (deleted issues design). */
  protected readonly sections = computed(() => {
    const base = ['/projects', this.key(), 'settings'];
    const admin = this.store.project()?.role === 'Admin';
    return [
      { label: $localize`General`, link: base },
      { label: $localize`Issue types`, link: [...base, 'types'] },
      { label: $localize`Statuses`, link: [...base, 'statuses'] },
      { label: $localize`Workflow`, link: [...base, 'workflow'] },
      { label: $localize`Fields`, link: [...base, 'fields'] },
      // Code and environments (code-and-releases design): a delivery project's only.
      ...(this.store.project()?.kind === 'delivery'
        ? [{ label: $localize`Code and environments`, link: [...base, 'code'] }]
        : []),
      { label: $localize`Changes`, link: [...base, 'changes'] },
      ...(admin ? [{ label: $localize`Deleted issues`, link: [...base, 'deleted'] }] : []),
    ];
  });
  private readonly router = inject(Router);
  /** Deleted issues is the section shown: the aside says what a deleted issue keeps, since a restore is in the issue's history, not in Changes. The router's `isActive` signal, as the nav's. */
  private readonly deletedShown = computed(() =>
    isActive(
      this.router.createUrlTree(['/projects', this.key(), 'settings', 'deleted']),
      this.router,
      {
        paths: 'exact',
        queryParams: 'ignored',
        fragment: 'ignored',
        matrixParams: 'ignored',
      },
    ),
  );
  protected readonly onDeleted = computed(() => this.deletedShown()());
  /** Code and environments is the section shown: the aside says what it changes, with the project's branch prefix in its example. */
  private readonly codeShown = computed(() =>
    isActive(
      this.router.createUrlTree(['/projects', this.key(), 'settings', 'code']),
      this.router,
      { paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored' },
    ),
  );
  protected readonly onCode = computed(() => this.codeShown()());
  private readonly code = inject(CodeStore);
  /** The aside's example of "Copy branch name", with the project's prefix and key. */
  protected readonly branchExample = computed(() =>
    branchName(
      this.code.project(this.key())?.branchPrefix ?? CODE_BRANCH_PREFIX_DEFAULT,
      `${this.key()}-221`,
      $localize`Signature pad draws off-centre`,
    ),
  );
  protected readonly asideSliding = computed(() => reordering().has('deleted-issues'));

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        this.retry.forget();
        void this.store.load(key);
      });
    });
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load(this.key()));
  }

  protected async unarchive(): Promise<void> {
    const name = this.store.project()?.name ?? '';
    const outcome = await this.store.send('unarchive', 'post', '/unarchive', {});
    if (outcome.ok) {
      this.toasts.show($localize`${name}:name: is no longer archived.`, 'done');
    } else if (outcome.reason === 'refused' && outcome.code === 'project_not_archived') {
      this.toasts.show($localize`This project is not archived.`);
    } else if (outcome.reason === 'forbidden') {
      this.toasts.show($localize`You can no longer do this. Your role may have changed.`);
    } else if (outcome.reason !== 'gone') {
      this.toasts.show($localize`${name}:name: could not be unarchived. Try again.`);
    }
    // Unarchive is gone with the banner: focus goes to the section's first field (General's Name), or the h1 rather than the page's end.
    refocusAfterRender(this.injector, this.host, () =>
      this.host.querySelector<HTMLElement>('[main] input:not([readonly])'),
    );
  }
}
