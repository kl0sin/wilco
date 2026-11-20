import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { ProjectsStore } from './projects.store';
import { ButtonDirective } from '../ui/atoms/button';

@Component({
  selector: 'app-project-list-page',
  imports: [RouterLink, ButtonDirective],
  templateUrl: './project-list-page.html',
  styles: `
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 16px;
      margin-top: 16px;
    }
    a.card {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 16px 18px;
      color: var(--text);
      text-decoration: none;
    }
    .name {
      font-size: 16px;
      font-weight: 600;
    }
    .meta {
      display: flex;
      gap: 8px;
      color: var(--text2);
    }
  `,
})
export class ProjectListPage {
  protected readonly store = inject(ProjectsStore);
  private readonly session = inject(SessionStore);
  protected readonly mayCreate = () => this.session.can('create', 'Project');

  constructor() {
    void this.store.load();
  }
}
