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
import { RouterLink, RouterOutlet } from '@angular/router';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { ProjectTile } from '../ui/atoms/project-tile';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { Split } from '../ui/layout/split';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { SettingsNav } from './settings-nav';
import { SettingsStore } from './settings.store';

/** A project's settings (settings-general frames 01 and 11 to 17, 22): the header (the project tile, the crumb back to its issues and the h1 "Settings"), the archived banner with Unarchive for an Admin, then the nav column and the section in a split with the "What settings change" note. A container: it provides `SettingsStore` to the sections its outlet shows, loads it when the key changes, and shows loading, failed (Try again) and missing. Members and Viewers read every section; the lead tells them why nothing can be changed (decision 36). */
@Component({
  selector: 'app-settings-page',
  imports: [
    RouterLink,
    RouterOutlet,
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
      --settings-nav-width: 200px;
    }
    app-page-header {
      --page-header-space: var(--space-28);
    }
    .heading {
      --settings-tile: 48px;
      display: flex;
      align-items: center;
      gap: var(--space-16);
      min-inline-size: 0;
    }
    .titles {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      min-inline-size: 0;
    }
    .titles h1 {
      overflow-wrap: anywhere;
    }
    .crumb-name {
      overflow-wrap: anywhere;
    }
    .crumb-key {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
      color: var(--text3);
    }
    .tile-wait {
      flex-shrink: 0;
      inline-size: var(--settings-tile);
      block-size: var(--settings-tile);
      border-radius: 30%;
    }
    .tile-wait:not(.wl-skeleton) {
      background: var(--strip-track);
    }
    .crumb-wait {
      inline-size: calc(var(--settings-tile) + var(--space-32));
      block-size: var(--space-14);
      margin-block: var(--space-6) var(--space-4);
    }
    .grid {
      display: grid;
      grid-template-columns: var(--settings-nav-width) minmax(0, 1fr);
      column-gap: var(--space-32);
      align-items: start;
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
    /* The archived banner (settings-general frame 11): the list cards' look, the sentence, and Unarchive for an Admin. */
    .banner {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-10) var(--space-12);
      margin-block-end: var(--space-24);
      padding-block: var(--space-10);
      padding-inline: var(--space-16) var(--space-10);
      border-radius: var(--radius-panel);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .banner p {
      flex: 1 1 auto;
      min-inline-size: 0;
      margin: 0;
      overflow-wrap: anywhere;
    }
    .banner app-icon {
      color: var(--text2);
    }
    /* Loading (frame 15): the nav and three fields as skeletons, in sight after the wait. */
    .nav-wait {
      display: flex;
      flex-direction: column;
      gap: var(--space-20);
      padding: var(--space-6) var(--space-14);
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
      /* The h1 in the section size beside the tile (settings-general frame 22). */
      .titles h1 {
        font-size: var(--fs-display-section);
        line-height: var(--lh-display-section);
      }
      .grid {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-20);
      }
      .nav-wait {
        flex-direction: row;
        flex-wrap: wrap;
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
  /** The sections built so far; Changes adds its line with its task (plan M7 Task 23). */
  protected readonly sections = computed(() => {
    const base = ['/projects', this.key(), 'settings'];
    return [
      { label: $localize`General`, link: base },
      { label: $localize`Issue types`, link: [...base, 'types'] },
      { label: $localize`Statuses`, link: [...base, 'statuses'] },
      { label: $localize`Workflow`, link: [...base, 'workflow'] },
      { label: $localize`Fields`, link: [...base, 'fields'] },
    ];
  });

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
