import { Component, PendingTasks, effect, inject, input, signal, untracked } from '@angular/core';
import { projectServiceSchema } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { Switch } from '../ui/atoms/switch';

let switches = 0;

/** "Notify me about requests" (Customer Service design, "Who hears about requests"): the viewer's own place on the project's list, beside "From customers" and on Customer requests. Anyone who reads the project may switch it; it reads the project's Customer Service once, and shows nothing until it has. */
@Component({
  selector: 'app-notify-requests',
  imports: [Switch],
  template: `
    @if (watching() !== null) {
      <span [id]="id" i18n>Notify me about requests</span>
      <app-switch
        [labelledBy]="id"
        [checked]="!!watching()"
        [busy]="busy()"
        (toggled)="toggle($event)"
      />
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
      font-size: var(--fs-small);
      color: var(--text2);
      white-space: nowrap;
    }
  `,
})
export class NotifyRequests {
  readonly projectKey = input.required<string>();
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  protected readonly id = `wl-notify-requests-${++switches}`;
  protected readonly watching = signal<boolean | null>(null);
  /** Nobody is on the list: a new or late request reaches nobody's For you (team review I1). */
  readonly nobody = signal(false);
  protected readonly busy = signal(false);

  private get path(): string {
    return `/projects/${encodeURIComponent(this.projectKey())}/service`;
  }

  constructor() {
    effect(() => {
      this.projectKey();
      untracked(
        () =>
          void trackPending(this.tasks, async () => {
            const answer = await this.api.get(this.path, projectServiceSchema);
            this.watching.set(answer.ok ? answer.data.watching : null);
            this.nobody.set(answer.ok && answer.data.watchers.length === 0);
          }),
      );
    });
  }

  protected async toggle(on: boolean): Promise<void> {
    const me = this.session.person()?.id;
    if (!me || this.busy()) return;
    this.busy.set(true);
    const path = `${this.path}/watchers/${encodeURIComponent(me)}`;
    const answer = on
      ? await this.api.put(path, {}, projectServiceSchema)
      : await this.api.delete(path, projectServiceSchema);
    this.busy.set(false);
    if (answer.ok) {
      this.watching.set(answer.data.watching);
      this.nobody.set(answer.data.watchers.length === 0);
    } else this.toasts.show($localize`Notifying was not changed. Try again.`);
  }
}
