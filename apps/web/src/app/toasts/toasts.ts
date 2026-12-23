import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '../ui/atoms/button';
import { ToastService } from './toast.service';
import { Enter, Leave } from '../ui/atoms/enter-leave';
import { WholeKeys } from '../ui/atoms/whole-keys';

/** The one toast: fades in when a message appears and out when it is dismissed; a replaced message swaps its text in place. An issue key in its words never breaks at its hyphen. */
@Component({
  selector: 'app-toasts',
  imports: [Enter, Leave, ButtonDirective, RouterLink, WholeKeys],
  template: `
    @if (toasts.current(); as toast) {
      <div
        class="toast"
        [attr.role]="toast.tone === 'done' ? 'status' : 'alert'"
        [appEnter]="'wl-enter'"
        [appLeave]="'wl-exit'"
      >
        <!-- One line, so the words carry no space at either end; each issue key in one piece ("DSP-51" never breaks at its hyphen at 390: minors round review, minor 4); the name (a branch) after one space, in mono. -->
        <!-- prettier-ignore -->
        <p>@if (toast.parts; as parts) {@for (part of parts; track $index) {@if (part.bold) {<b>{{ part.text }}</b>} @else {{{ part.text }}}}} @else {<app-whole-keys [text]="toast.text" />}@if (toast.mono) {&ngsp;<span class="mono">{{ toast.mono }}</span>}</p>
        @if (toast.link; as link) {
          <a class="open" [routerLink]="link" i18n>Open</a>
        }
        @if (toast.action; as action) {
          <button type="button" appButton="ghost" size="md" class="act" (click)="action.run()">
            {{ action.label }}
          </button>
        }
        <button type="button" appButton="ghost" size="md" (click)="toasts.dismiss()" i18n>
          Dismiss
        </button>
      </div>
    }
  `,
  styles: `
    /* Centred without a transform, which the enter and exit motion animate. As wide as the message, within the narrow gutter. Above a save bar that is shown (--toast-lift). */
    .toast {
      position: fixed;
      inset-inline: 0;
      bottom: max(var(--space-24), calc(var(--toast-lift) + var(--space-8)));
      z-index: var(--z-toast);
      box-sizing: border-box;
      width: max-content;
      max-width: calc(100vw - 2 * var(--gutter-narrow));
      margin-inline: auto;
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-height: var(--control-xl);
      /* The mockup's 0 18 0 16; Dismiss brings its own end padding (14), so its text still ends 18 from the edge. */
      padding-block: var(--space-4);
      padding-inline: var(--space-16) var(--space-4);
      border-radius: var(--radius-pill);
      background: var(--ink);
      box-shadow: var(--ring-ink), var(--toast-shadow);
      color: var(--toast-text2);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    p {
      margin: 0;
      color: var(--on-ink);
    }
    b {
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    .mono {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-sm);
      overflow-wrap: anywhere;
    }
    .open,
    .act {
      color: var(--on-ink);
      font-weight: var(--fw-strong);
    }
    /* The global ring is --text, which in light is the toast's own ink fill. */
    button:focus-visible,
    .open:focus-visible {
      outline-color: var(--on-ink);
    }
  `,
})
export class Toasts {
  protected readonly toasts = inject(ToastService);
}
