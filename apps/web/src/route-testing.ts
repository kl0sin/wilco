import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, type Params } from '@angular/router';
import type { BehaviorSubject } from 'rxjs';

/** For a spec that draws a routed page outside an outlet: the page reads the router's root route, which has no path parameters, query or data of its own, so this gives it the page's. Each part is a BehaviorSubject the router moves only when its own snapshot of the root changes, which a spec's navigation never does. */
export function setRoute(part: 'params' | 'queryParams' | 'data', values: Params): void {
  (TestBed.inject(ActivatedRoute)[part] as BehaviorSubject<Params>).next(values);
}
