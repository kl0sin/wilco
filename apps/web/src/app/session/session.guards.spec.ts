import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, type CanActivateFn, type UrlTree } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { SessionClient } from './session.client';
import { mayCreateProject, signedIn, signedOut } from './session.guards';
import { ANNA, PIOTR } from './testing';

// Nothing is loaded beforehand, so a guard that did not wait for the first load would see nobody.
async function run(
  guard: CanActivateFn,
  me: Me | null | 'error',
  url?: string,
): Promise<true | string> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
    ],
  });
  const result = await TestBed.runInInjectionContext(() => guard({} as never, { url } as never));
  return result === true ? true : TestBed.inject(Router).serializeUrl(result as UrlTree);
}

describe('route guards', () => {
  it('let a signed-in person into the app', async () =>
    expect(await run(signedIn, ANNA)).toBe(true));
  it('send anyone else to the sign-in page', async () =>
    expect(await run(signedIn, null)).toBe('/sign-in'));
  it('send anyone else back to the page they asked for after signing in', async () =>
    expect(await run(signedIn, null, '/connect/authorize?client_id=c&state=s')).toBe(
      '/sign-in?next=%2Fconnect%2Fauthorize%3Fclient_id%3Dc%26state%3Ds',
    ));
  it('keep a signed-in person off the sign-in page', async () =>
    expect(await run(signedOut, ANNA)).toBe('/'));
  it('show the sign-in page to anyone else', async () =>
    expect(await run(signedOut, null)).toBe(true));
  it('send everyone to the sign-in page with a reason when the session cannot be read', async () =>
    expect(await run(signedIn, 'error')).toBe('/sign-in?error=server_error'));
  it('show the sign-in page when the session cannot be read', async () =>
    expect(await run(signedOut, 'error')).toBe(true));
  it('let a person who may create projects open the New project page', async () =>
    expect(await run(mayCreateProject, ANNA)).toBe(true));
  it('send a Member who may not create projects back to Projects', async () =>
    expect(await run(mayCreateProject, PIOTR)).toBe('/'));
  it('leave anyone not signed in to the signed-in guard', async () =>
    expect(await run(mayCreateProject, null)).toBe(true));
});
