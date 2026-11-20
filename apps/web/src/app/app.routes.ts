import { Routes } from '@angular/router';
import { NotFoundPage } from './not-found/not-found-page';
import { signedIn, signedOut } from './session/session.guards';
import { SignInPage } from './sign-in/sign-in-page';
import { StatusPage } from './status/status-page';

export const routes: Routes = [
  { path: '', component: StatusPage, canActivate: [signedIn], title: $localize`Status – wilco` },
  {
    path: 'sign-in',
    component: SignInPage,
    canActivate: [signedOut],
    title: $localize`Sign in – wilco`,
  },
  { path: '**', component: NotFoundPage, title: $localize`Page not found – wilco` },
];
