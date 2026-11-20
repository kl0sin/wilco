import type { Routes } from '@angular/router';
import { Styleguide } from './styleguide';
import { StyleguidePage } from './styleguide-page';

/** The living styleguide (docs/design/design-system.md 8): unguarded, no API calls. */
export default [
  { path: '', component: Styleguide },
  { path: 'pages/:sample', component: StyleguidePage },
] satisfies Routes;
