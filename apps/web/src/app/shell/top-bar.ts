import { Component, inject } from '@angular/core';
import { SessionStore } from '../session/session.store';
import { UserMenu } from './user-menu';

@Component({
  selector: 'app-top-bar',
  imports: [UserMenu],
  templateUrl: './top-bar.html',
  styles: `
    :host {
      display: block;
    }
    header {
      display: flex;
      align-items: center;
      gap: 8px 24px;
      min-height: 64px;
      padding: 0 24px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: var(--font-display);
      font-size: 28px;
      line-height: 28px;
      font-weight: 800;
      color: var(--text);
    }
    .brand svg {
      flex-shrink: 0;
      display: block;
    }
    .brand rect {
      fill: var(--accent);
    }
    .brand circle {
      fill: var(--on-accent);
    }
    .brand path {
      stroke: var(--on-accent);
    }
    .brand > span {
      margin-top: -3px;
    }
    app-user-menu,
    .sign-out {
      margin-left: auto;
    }
    .sign-out {
      border: 0;
      border-radius: 999px;
      padding: 0 16px;
      height: 36px;
      background: var(--ink);
      color: var(--on-ink);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
  `,
})
export class TopBar {
  private readonly store = inject(SessionStore);
  protected readonly person = this.store.person;

  protected signOut(): void {
    void this.store.signOut();
  }
}
