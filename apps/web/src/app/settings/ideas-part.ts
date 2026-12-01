import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '../ui/atoms/button';

/** What the part says: the project has its own Ideas, or has none and the person may start them, or has none and may not. */
export type IdeasPartState = 'started' | 'start' | 'none';

/**
 * Settings › General's "Ideas" part (Ideas per project design, "Switching on"): a part of its own beside the form, as the archive card is, never inside it. Started: who reads them, "Open Ideas" and their "Stages and fields". Not started: "{project} has no Ideas yet." with "Start Ideas for {project}" for a project Admin (busy while it is sent, a refusal said under the words), or the sentence that a project Admin starts them. No count, nothing orange.
 */
@Component({
  selector: 'app-ideas-part',
  imports: [RouterLink, ButtonDirective],
  template: `
    <div class="words">
      <b i18n>Ideas</b>
      @switch (state()) {
        @case ('started') {
          <p i18n>
            {{ project() }} has its own Ideas. Everyone who reads {{ project() }} reads them; its
            Members and Admins change them.
          </p>
        }
        @case ('start') {
          <p i18n>{{ project() }} has no Ideas yet.</p>
        }
        @default {
          <p i18n>{{ project() }} has no Ideas yet. A project Admin can start them here.</p>
        }
      }
      @if (refusal(); as refusal) {
        <p class="refusal" role="alert">{{ refusal }}</p>
      }
    </div>
    <div class="act">
      @if (state() === 'started') {
        <a appButton="line" [routerLink]="['/projects', projectKey(), 'ideas']" i18n>Open Ideas</a>
        <a appButton="ghost" [routerLink]="['/projects', ideasKey(), 'settings']" i18n
          >Stages and fields</a
        >
      } @else if (state() === 'start') {
        <button
          type="button"
          appButton="accent"
          data-ideas-start
          [busy]="busy()"
          (click)="start.emit()"
          i18n
        >
          Start Ideas for {{ project() }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      --ideas-words: 260px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--space-12) var(--space-24);
      /* A plain row under the form, no frame (the owner, 2026-12-01): its words start where the form's fields do. */
      margin-block-start: var(--space-8);
      padding: var(--space-20) var(--space-24);
    }
    .words {
      flex: 1 1 var(--ideas-words);
      min-inline-size: 0;
    }
    b {
      display: block;
      margin-block-end: var(--space-2);
      font-weight: var(--fw-strong);
    }
    p {
      margin: 0;
      color: var(--text2);
    }
    .refusal {
      margin-block-start: var(--space-6);
      color: var(--danger-text);
    }
    .act {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
    }
    @media (width < 640px) {
      :host {
        padding: var(--space-16);
      }
      .act {
        inline-size: 100%;
      }
    }
  `,
})
export class IdeasPart {
  /** The project's name. */
  readonly project = input.required<string>();
  readonly projectKey = input.required<string>();
  /** The project's own Ideas' key, once started. */
  readonly ideasKey = input<string | null>(null);
  readonly state = input.required<IdeasPartState>();
  readonly busy = input(false);
  readonly refusal = input<string | null>(null);
  readonly start = output();
}
