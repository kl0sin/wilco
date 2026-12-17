import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, type CanActivateFn, type UrlTree } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { SessionClient } from './session.client';
import { customerToPortal, signedIn, signedOut } from './session.guards';
import { ANNA } from './testing';

// Nothing is loaded beforehand, so a guard that did not wait for the first load would see nobody.
async function run(
  guard: CanActivateFn,
  me: Me | null | 'customer' | 'error',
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
  it('send a customer who opens a team page to the support portal', async () => {
    expect(await run(signedIn, 'customer', '/projects/DSP/issues')).toBe('/support');
  });
  it('send a customer who opens the team sign-in to the support portal', async () =>
    expect(await run(signedOut, 'customer')).toBe('/support'));
  it('send a customer who opens an unknown address to the support portal', async () => {
    expect(await run(customerToPortal, 'customer', '/projects/DSP/old/bookmark')).toBe('/support');
  });
  it.each([
    ['a team member', ANNA],
    ['nobody signed in', null],
  ] as const)('show %s the Page not found', async (_who, me) =>
    expect(await run(customerToPortal, me)).toBe(true),
  );
});
