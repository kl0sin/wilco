import { Component, PendingTasks, computed, inject, signal, type OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { tokenListSchema, type Token } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from '../session/session.store';
import { BeaconBackdrop } from '../ui/atoms/beacon-backdrop';
import { NOW } from '../ui/format/now';
import { Stage } from '../ui/layout/stage';
import { connectionName, freshConnection } from './clients';
import { assistantIcon } from './connect-tiles';
import { ConnectedCard } from './connected-card';

/** Where the browser lands after Allow from Claude Desktop's add-on (its `--auth-success-url`, apps/api/src/connect/mcpb.ts), and after Deny with `?result=denied` (its bridge.mjs): a full screen of its own, as sign-in (connect-done prototype, take A; the route has no shell). Allowed, it reads the person's connections once and speaks of the newest sign-in of the last ten minutes, which the add-on made just before it sent the browser here; when there is none, or the list does not come, it says "Connected" without naming anyone. Nothing but the denied flag is taken from the address, so a crafted link cannot make it say an assistant may change issues. */
@Component({
  selector: 'app-connected-page',
  imports: [BeaconBackdrop, ConnectedCard, Stage],
  template: `
    <app-stage>
      <app-beacon-backdrop backdrop [quiet]="denied()" [arrival]="arrival()" />
      @if (denied()) {
        <app-connected-card denied />
      } @else if (looked()) {
        <app-connected-card [person]="person()" [token]="fresh()" />
      }
      <footer foot class="wl-quiet">
        <span i18n>Runs on wilco</span>&ngsp;<span i18n>Open source</span>
      </footer>
    </app-stage>
  `,
  styles: `
    footer {
      display: flex;
      justify-content: space-between;
      gap: var(--space-16);
    }
  `,
})
export class ConnectedPage implements OnInit {
  /** `?result=denied`, from the add-on's bridge after Deny. A repeated one binds as a list: its first value counts, as in the route's title. */
  readonly result = toSignal(
    inject(ActivatedRoute).queryParams.pipe(
      map((values) => [values['result'] as string | string[] | undefined].flat()[0]),
    ),
    { requireSync: true },
  );
  protected readonly denied = computed(() => this.result() === 'denied');
  protected readonly person = inject(SessionStore).person;
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly now = inject(NOW);
  /** The list was answered, or failed: the card can say what it knows. */
  protected readonly looked = signal(false);
  protected readonly fresh = signal<Token | null>(null);
  /** The assistant's tile on the orbit, with the card, only when a connection just arrived (its own icon when wilco knows the name, a plug otherwise); else the backdrop stays as on sign-in. */
  protected readonly arrival = computed(() => {
    const fresh = this.denied() ? null : this.fresh();
    return fresh ? assistantIcon(connectionName(fresh)) : null;
  });

  ngOnInit(): void {
    if (this.denied()) return;
    void trackPending(this.tasks, async () => {
      const list = await this.api.get('/tokens', tokenListSchema);
      if (list.ok) this.fresh.set(freshConnection(list.data.items, this.now().getTime()));
      this.looked.set(true);
    });
  }
}
