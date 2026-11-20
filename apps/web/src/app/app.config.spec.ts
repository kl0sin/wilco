import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { SessionClient } from './session/session.client';

describe('appConfig', () => {
  it('starts loading the session when the app starts, without waiting for the answer', async () => {
    const me = vi.fn(() => new Promise<null>(() => undefined)); // never answers
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, { provide: SessionClient, useValue: { me } }],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    expect(me).toHaveBeenCalledOnce();
  });
  it('keeps the routes in order, each with a title, the not-found page last and without a guard', () => {
    expect(
      routes.map((route) => [
        route.path,
        route.title,
        route.canActivate?.length ?? 0,
        route.loadComponent !== undefined,
      ]),
    ).toEqual([
      ['', 'Projects – wilco', 1, false],
      ['projects/new', 'New project – wilco', 1, true],
      ['status', 'Status – wilco', 1, false],
      ['sign-in', 'Sign in – wilco', 1, false],
      ['**', 'Page not found – wilco', 0, false],
    ]);
  });
});
