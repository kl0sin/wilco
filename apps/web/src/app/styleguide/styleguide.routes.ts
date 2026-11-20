import type { Routes } from '@angular/router';
import { Styleguide } from './styleguide';

/** The living styleguide (docs/design/design-system.md 8): unguarded, no API calls. */
export default [{ path: '', component: Styleguide }] satisfies Routes;
