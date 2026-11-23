import { Injectable, inject } from '@angular/core';
import { SessionStore } from '../session/session.store';

/** The visit each board compares with (plan decision 18), per signed-in person and project, in memory only: a visit lasts until the app is loaded again, so opening a card and coming back keeps the marks, and a full reload or a new tab begins a new visit. Keyed by the person too, because signing out does not reload the app. `null` is a first visit: it stays unmarked from its start to its end. `ponytail:` memory per app session; a stored visit with an idle timeout if people find the marks clear too early or too late. */
@Injectable({ providedIn: 'root' })
export class BoardVisits {
  private readonly session = inject(SessionStore);
  private readonly held = new Map<string, string | null>();

  /** The visit held for this project, `undefined` when this person has none yet in this app session. */
  since(projectKey: string): string | null | undefined {
    return this.held.get(this.key(projectKey));
  }

  /** Holds `since` as this visit's, only when none is held. */
  remember(projectKey: string, since: string | null): void {
    const key = this.key(projectKey);
    if (!this.held.has(key)) this.held.set(key, since);
  }

  private key(projectKey: string): string {
    return JSON.stringify([this.session.person()?.id ?? null, projectKey]);
  }
}
