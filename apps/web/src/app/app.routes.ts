import { Routes } from '@angular/router';
import { NotFoundPage } from './not-found/not-found-page';
import { StatusPage } from './status/status-page';

export const routes: Routes = [
  { path: '', component: StatusPage, title: $localize`Status – wilco` },
  { path: '**', component: NotFoundPage, title: $localize`Page not found – wilco` },
];
