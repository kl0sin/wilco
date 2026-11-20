import type { ResolveFn, Routes } from '@angular/router';
import { DEV_ROUTES } from './dev-routes';
import { NotFoundPage } from './not-found/not-found-page';
import { ProjectListPage } from './projects/project-list-page';
import { signedIn, signedOut } from './session/session.guards';
import { SignInPage } from './sign-in/sign-in-page';
import { StatusPage } from './status/status-page';

/** The page's key in the title: `FLT – wilco`. */
const keyTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: – wilco`;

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
    path: 'projects/:key',
    loadComponent: () => import('./issues/issue-list-page').then((m) => m.IssueListPage),
    canActivate: [signedIn],
    title: keyTitle,
  },
  {
    path: 'issues/:key',
    loadComponent: () => import('./issues/issue-page').then((m) => m.IssuePage),
    canActivate: [signedIn],
    title: keyTitle,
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
  ...DEV_ROUTES,
  { path: '**', component: NotFoundPage, title: $localize`Page not found – wilco` },
];
