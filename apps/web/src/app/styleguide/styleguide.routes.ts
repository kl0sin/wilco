import type { Routes } from '@angular/router';
import { CATEGORIES, Styleguide } from './styleguide';
import { StyleguidePage } from './styleguide-page';

/** The living styleguide (docs/design/design-system.md 8): unguarded, no API calls. The index, a page per category, and the page-level samples. */
export default [
  { path: '', component: Styleguide },
  { path: 'pages/:sample', component: StyleguidePage },
  ...CATEGORIES.map(({ path, name }) => ({
    path,
    component: Styleguide,
    data: { category: path },
    title: $localize`${name}:category: – Styleguide – wilco`,
  })),
] satisfies Routes;
