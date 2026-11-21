import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { Component, Injectable, Injector, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { announcerId } from '../atoms/announce';
import { ButtonDirective } from '../atoms/button';

/** What to ask: the question as the heading, what happens as the body, the verb of the action ("Revoke token"), and whether that action destroys something (`danger`). */
export interface ConfirmRequest {
  heading: string;
  body: string;
  action: string;
  tone: 'default' | 'danger';
}

interface ConfirmData {
  request: ConfirmRequest;
  headingId: string;
  bodyId: string;
}

let dialogs = 0;

/** The dialog's card (controls mockup): the question, what happens, Cancel first and the action. It names the app's polite live region in its `aria-owns`: while it is open, `aria-modal` hides the rest of the page, the region included, from screen readers. */
@Component({
  selector: 'app-confirm-dialog',
  imports: [ButtonDirective],
  host: { '[attr.aria-owns]': 'announcer' },
  template: `
    <div class="card" animate.enter="wl-enter">
      <h2 class="wl-heading-section" [id]="data.headingId">{{ data.request.heading }}</h2>
      <p [id]="data.bodyId">{{ data.request.body }}</p>
      <div class="actions">
        <button type="button" appButton data-autofocus (click)="ref.close(false)" i18n>
          Cancel
        </button>
        <button
          type="button"
          [appButton]="data.request.tone === 'danger' ? 'danger' : 'ink'"
          (click)="ref.close(true)"
        >
          {{ data.request.action }}
        </button>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      box-sizing: border-box;
      inline-size: var(--dialog-width);
      max-inline-size: 100%;
      padding: var(--space-28);
      border-radius: var(--radius-card);
      background: var(--card);
      box-shadow: var(--card-shadow), var(--toast-shadow);
      color: var(--text);
    }
    h2 {
      overflow-wrap: anywhere;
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
  `,
})
class ConfirmDialogCard {
  protected readonly data = inject<ConfirmData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly announcer = announcerId(inject(Injector));
}

/** Asks a yes-or-no question in a modal dialog (docs/design/design-system.md 5.5 Dialog, confirm): focus starts on Cancel, Escape and the backdrop cancel, and focus returns to the element that had it. One at a time: a second question while one is open is answered no at once, so two clicks never stack two dialogs. */
@Injectable({ providedIn: 'root' })
export class ConfirmDialog {
  private readonly dialog = inject(Dialog);
  private asking = false;

  /** True only when the person chose the action. */
  async confirm(request: ConfirmRequest): Promise<boolean> {
    if (this.asking) return false;
    this.asking = true;
    const id = `wl-dialog-${++dialogs}`;
    const data: ConfirmData = { request, headingId: `${id}-heading`, bodyId: `${id}-body` };
    try {
      const ref = this.dialog.open<boolean, ConfirmData, ConfirmDialogCard>(ConfirmDialogCard, {
        data,
        role: 'dialog',
        ariaModal: true,
        ariaLabelledBy: data.headingId,
        ariaDescribedBy: data.bodyId,
        // A selector, not 'first-tabbable': the safe answer is the one to start on, whatever comes first.
        autoFocus: '[data-autofocus]',
        restoreFocus: true,
        hasBackdrop: true,
        backdropClass: 'wl-veil',
        panelClass: 'wl-dialog-pane',
      });
      return (await firstValueFrom(ref.closed)) === true;
    } finally {
      this.asking = false;
    }
  }
}
