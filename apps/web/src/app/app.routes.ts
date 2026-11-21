import type { ResolveFn, Routes } from '@angular/router';
import { DEV_ROUTES } from './dev-routes';
import { NotFoundPage } from './not-found/not-found-page';
import { signedIn, signedOut } from './session/session.guards';
import { StatusPage } from './status/status-page';

/** The page's key in the title: `FLT – wilco`. */
const keyTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: – wilco`;

/** The members page's title: `SEC members – wilco`. */
const membersTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: members – wilco`;

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./projects/project-list-page').then((m) => m.ProjectListPage),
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
    path: 'projects/:key/members',
    loadComponent: () => import('./people/members-page').then((m) => m.MembersPage),
    canActivate: [signedIn],
    title: membersTitle,
  },
  {
    path: 'issues/:key',
    loadComponent: () => import('./issues/issue-page').then((m) => m.IssuePage),
    canActivate: [signedIn],
    title: keyTitle,
  },
  {
    path: 'connect',
    loadComponent: () => import('./connect/connect-page').then((m) => m.ConnectPage),
    canActivate: [signedIn],
    title: $localize`Connect your assistant – wilco`,
  },
  {
    path: 'people',
    loadComponent: () => import('./people/people-page').then((m) => m.PeoplePage),
    canActivate: [signedIn],
    title: $localize`People – wilco`,
  },
  {
    path: 'status',
    component: StatusPage,
    canActivate: [signedIn],
    title: $localize`Status – wilco`,
  },
  {
    path: 'sign-in',
    loadComponent: () => import('./sign-in/sign-in-page').then((m) => m.SignInPage),
    canActivate: [signedOut],
    title: $localize`Sign in – wilco`,
  },
  ...DEV_ROUTES,
  { path: '**', component: NotFoundPage, title: $localize`Page not found – wilco` },
];
