import { DIALOG_DATA, Dialog, type DialogConfig, DialogRef } from '@angular/cdk/dialog';
import type { ComponentType } from '@angular/cdk/portal';
import {
  Component,
  Injectable,
  Injector,
  type TemplateRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { announcerId } from '../atoms/announce';
import { ButtonDirective } from '../atoms/button';
import { Enter } from '../atoms/enter-leave';

/** What to ask: the question as the heading, what happens as the body, the verb of the action ("Revoke token"), and whether that action destroys something (`danger`). `cancel` words the safe answer when "Cancel" would not fit ("Stay", leaving a page with unsaved changes). `returnTo` is where focus goes back when the element that had it will be gone by then (a menu's item: its "⋯"). `run`, when given, is what the action does: the dialog stays open with the action busy (`busyLabel` said politely), Cancel unavailable and Escape and the backdrop held until it settles (sprint frame 15), and only then answers. */
export interface ConfirmRequest {
  heading: string;
  body: string;
  /** Paragraphs after the body, each its own, when one sentence does not say it all. */
  more?: readonly string[];
  action: string;
  tone: 'default' | 'danger';
  cancel?: string;
  run?: () => Promise<unknown>;
  busyLabel?: string;
  returnTo?: HTMLElement | undefined;
}

/** The ids `openDialogCard` gives a dialog's heading and body, in its data: the dialog is labelled and described by them. */
export interface DialogIds {
  headingId: string;
  bodyId: string;
}

let dialogs = 0;

/**
 * The card of every modal dialog (controls mockup; settings-types frames 05 to 09): the heading, the body sentence (the default content), then what the dialog adds (`[cardExtra]`: a choice, a refusal line) and its buttons (`[cardAction]`, the safe answer first). Under 640 px the actions stack full width with the action on top (settings-general frame 26), while focus order keeps the safe answer first. It names the app's polite live region in its `aria-owns`: while it is open, `aria-modal` hides the rest of the page, the region included, from screen readers. Opened with `openDialogCard`, which gives the ids.
 */
@Component({
  selector: 'app-dialog-card',
  imports: [Enter],
  host: { '[attr.aria-owns]': 'announcer' },
  template: `
    <div class="card" [appEnter]="'wl-enter'">
      <h2 class="wl-heading-section" [id]="ids.headingId">{{ heading() }}</h2>
      <p [id]="ids.bodyId"><ng-content /></p>
      <ng-content select="[cardExtra]" />
      <div class="actions"><ng-content select="[cardAction]" /></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    /* A card taller than the screen scrolls inside itself (Ship with its issues and customers at 390 px), so its buttons stay in reach. */
    .card {
      box-sizing: border-box;
      inline-size: var(--dialog-width);
      max-inline-size: 100%;
      max-block-size: calc(100dvh - 2 * var(--gutter-narrow));
      overflow-y: auto;
      padding: var(--space-28);
      border-radius: var(--radius-card);
      background: var(--card);
      box-shadow: var(--card-shadow), var(--toast-shadow);
      color: var(--text);
    }
    h2 {
      overflow-wrap: anywhere;
    }
    /* A dialog whose fields say it all (the sprint dialog) has no body sentence. */
    p:empty {
      display: none;
    }
    p {
      margin: var(--space-10) 0 0;
      font-size: var(--fs-body);
      line-height: var(--lh-long);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--space-12);
      margin-block-start: var(--space-28);
    }
    /* Windows contrast themes drop box-shadow: the card keeps an edge as an outline. */
    @media (forced-colors: active) {
      .card {
        --forced-edge: 1px;
        outline: var(--forced-edge) solid;
        outline-offset: calc(-1 * var(--forced-edge));
      }
    }
    @media (width < 640px) {
      .actions {
        flex-direction: column-reverse;
        align-items: stretch;
      }
    }
  `,
})
export class DialogCard {
  readonly heading = input.required<string>();
  protected readonly ids = inject<DialogIds>(DIALOG_DATA);
  protected readonly announcer = announcerId(inject(Injector));
}

/** Every dialog of the app opens through here (`openDialogCard`, New issue, the board's move panel and sheet, the command menu): a page's view transition still running ends first, so the dialog is drawn on the page itself. Chrome 158's renderer crashed when a dialog took the command menu's place on a scrolling page (both block the root's scroll) during a route's transition; what in the browser crashed is not known. */
export function openDialog<R, D, C>(
  dialog: Dialog,
  content: ComponentType<C> | TemplateRef<C>,
  config: DialogConfig<D, DialogRef<R, C>>,
): DialogRef<R, C> {
  document.activeViewTransition?.skipTransition();
  return dialog.open<R, D, C>(content, config);
}

/** Opens `component` (whose template is an `app-dialog-card`) as a modal dialog with `data` and the card's ids, described by the body and by `more` paragraphs after it (ids `<bodyId>-0`, `-1`, …): focus starts on the element marked `data-autofocus` (the safe answer, whatever comes first), Escape and the backdrop close it unless the component sets `disableClose` meanwhile, and focus returns to the element that had it, or to `returnTo` as it closes. */
export function openDialogCard<R, D extends object, C>(
  dialog: Dialog,
  component: ComponentType<C>,
  data: D,
  returnTo?: HTMLElement,
  more = 0,
): DialogRef<R, C> {
  const id = `wl-dialog-${++dialogs}`;
  const ids: DialogIds = { headingId: `${id}-heading`, bodyId: `${id}-body` };
  const described = Array.from({ length: more }, (_, at) => `${ids.bodyId}-${at}`);
  return openDialog<R, D & DialogIds, C>(dialog, component, {
    data: { ...data, ...ids },
    role: 'dialog',
    ariaModal: true,
    ariaLabelledBy: ids.headingId,
    ariaDescribedBy: [ids.bodyId, ...described].join(' '),
    autoFocus: '[data-autofocus]',
    restoreFocus: returnTo ?? true,
    hasBackdrop: true,
    backdropClass: 'wl-veil',
    panelClass: 'wl-dialog-pane',
  });
}

/** The confirm dialog's card: the question, what happens, Cancel first and the action. */
@Component({
  selector: 'app-confirm-dialog',
  imports: [ButtonDirective, DialogCard],
  template: `
    <app-dialog-card [heading]="data.request.heading">
      {{ data.request.body }}
      @for (paragraph of data.request.more ?? []; track $index) {
        <p cardExtra [id]="data.bodyId + '-' + $index">{{ paragraph }}</p>
      }
      <button
        type="button"
        cardAction
        appButton
        data-autofocus
        [unavailable]="busy()"
        (click)="ref.close(false)"
      >
        @if (data.request.cancel; as cancel) {
          {{ cancel }}
        } @else {
          <ng-container i18n>Cancel</ng-container>
        }
      </button>
      <button
        type="button"
        cardAction
        [appButton]="data.request.tone === 'danger' ? 'danger' : 'ink'"
        [busy]="busy()"
        [busyLabel]="data.request.busyLabel"
        (click)="act()"
      >
        {{ data.request.action }}
      </button>
    </app-dialog-card>
  `,
  styles: `
    /* As the body sentence (DialogCard's p). */
    p {
      margin: var(--space-10) 0 0;
      font-size: var(--fs-body);
      line-height: var(--lh-long);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
  `,
})
class ConfirmDialogCard {
  protected readonly data = inject<{ request: ConfirmRequest } & DialogIds>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly busy = signal(false);

  protected async act(): Promise<void> {
    const run = this.data.request.run;
    if (!run) {
      this.ref.close(true);
      return;
    }
    if (this.busy()) return;
    this.busy.set(true);
    this.ref.disableClose = true;
    try {
      await run();
    } finally {
      this.ref.disableClose = false;
      this.ref.close(true);
    }
  }
}

/** Asks a yes-or-no question in a modal dialog (docs/design/design-system.md 5.5 Dialog, confirm): focus starts on Cancel, Escape and the backdrop cancel, and focus returns to the element that had it. With a `run`, the answer comes once the run has settled. One at a time: a second question while one is open is answered no at once, so two clicks never stack two dialogs. */
@Injectable({ providedIn: 'root' })
export class ConfirmDialog {
  private readonly dialog = inject(Dialog);
  private asking = false;

  /** True only when the person chose the action. */
  async confirm(request: ConfirmRequest): Promise<boolean> {
    if (this.asking) return false;
    this.asking = true;
    try {
      const ref = openDialogCard<boolean, { request: ConfirmRequest }, ConfirmDialogCard>(
        this.dialog,
        ConfirmDialogCard,
        { request },
        request.returnTo,
        request.more?.length,
      );
      return (await firstValueFrom(ref.closed)) === true;
    } finally {
      this.asking = false;
    }
  }
}
