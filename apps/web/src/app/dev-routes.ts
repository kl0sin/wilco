import type { Routes } from '@angular/router';

/** Routes for development only. The production build replaces this file with dev-routes.prod.ts (angular.json), so the styleguide is never bundled there. */
export const DEV_ROUTES: Routes = [
  {
    path: 'styleguide',
    loadChildren: () => import('./styleguide/styleguide.routes'),
    title: $localize`Styleguide – wilco`,
  },
];
