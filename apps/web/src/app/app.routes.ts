import { Routes } from '@angular/router';
import { NotFoundPage } from './not-found/not-found-page';
import { ProjectListPage } from './projects/project-list-page';
import { signedIn, signedOut } from './session/session.guards';
import { SignInPage } from './sign-in/sign-in-page';
import { StatusPage } from './status/status-page';

export const routes: Routes = [
  {
    path: '',
    component: ProjectListPage,
    canActivate: [signedIn],
    title: $localize`Projects – wilco`,
  },
  {
    path: 'projects/new',
    loadComponent: () => import('./projects/new-project-page').then((m) => m.NewProjectPage),
    canActivate: [signedIn],
    title: $localize`New project – wilco`,
  },
  {
    path: 'status',
    component: StatusPage,
    canActivate: [signedIn],
    title: $localize`Status – wilco`,
  },
  {
    path: 'sign-in',
    component: SignInPage,
    canActivate: [signedOut],
    title: $localize`Sign in – wilco`,
  },
  { path: '**', component: NotFoundPage, title: $localize`Page not found – wilco` },
];
