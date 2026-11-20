import { Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toasts',
  template: `
    @if (toasts.message(); as message) {
      <div role="alert" class="toast">
        <p>{{ message }}</p>
        <button type="button" class="focus-ring" (click)="toasts.dismiss()" i18n>Dismiss</button>
      </div>
    }
  `,
  styles: `
    .toast {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      /* Not the half viewport that left: 50% leaves to shrink-to-fit: as wide as the message, within the gutter. */
      box-sizing: border-box;
      width: max-content;
      max-width: calc(100vw - 32px);
      display: flex;
      align-items: center;
      gap: 16px;
      min-height: 40px;
      padding: 0 8px 0 18px;
      border-radius: 999px;
      background: var(--ink);
      box-shadow:
        inset 0 0 0 1px var(--ink-ring),
        var(--toast-shadow);
      color: var(--on-ink);
    }
    p {
      margin: 0;
    }
    button {
      min-height: 24px;
      padding: 0 10px;
      border: 0;
      background: none;
      font: inherit;
      color: var(--toast-text2);
      text-decoration: underline;
      cursor: pointer;
    }
    /* The global ring is --text, which in light is the toast's own ink fill. */
    button:focus-visible {
      outline-color: var(--on-ink);
    }
  `,
})
export class Toasts {
  protected readonly toasts = inject(ToastService);
}
