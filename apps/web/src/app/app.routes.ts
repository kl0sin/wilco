import { Routes } from '@angular/router';
import { NotFoundPage } from './not-found/not-found-page';
import { StatusPage } from './status/status-page';

export const routes: Routes = [
  { path: '', component: StatusPage },
  { path: '**', component: NotFoundPage },
];
