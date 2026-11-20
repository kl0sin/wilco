import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from './toast.service';
import { Toasts } from './toasts';

@Component({ template: '' })
class Blank {}

async function setup() {
  let me: Me | null = ANNA;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      {
        provide: SessionClient,
        useValue: { me: () => Promise.resolve(me), signOut: () => Promise.resolve(true) },
      },
    ],
  });
  const session = TestBed.inject(SessionStore);
  await session.load();
  const fixture = TestBed.createComponent(Toasts);
  const el = fixture.nativeElement as HTMLElement;
  const shown = async () => {
    await fixture.whenStable();
    return [...el.querySelectorAll('[role="alert"]')].map((alert) =>
      alert.querySelector('p')?.textContent?.trim(),
    );
  };
  const signIn = async (person: Me | null) => {
    me = person;
    await session.refresh();
  };
  return { el, shown, session, signIn, toasts: TestBed.inject(ToastService) };
}

describe('Toasts', () => {
  it('shows one message until it is dismissed or replaced', async () => {
    const { el, shown, toasts } = await setup();
    expect(await shown()).toEqual([]);
    toasts.show('Your change was not saved. Try again.');
    expect(await shown()).toEqual(['Your change was not saved. Try again.']);
    toasts.show('This issue changed while you were editing. Your change was not saved.');
    expect(await shown()).toEqual([
      'This issue changed while you were editing. Your change was not saved.',
    ]);
    el.querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
    expect(await shown()).toEqual([]);
  });
  it('shows nothing once the session ended, and nothing of one person to the next', async () => {
    const { shown, signIn, toasts } = await setup();
    toasts.show('This issue changed while you were editing. Your change was not saved.');
    // A request met an ended session: the page's own toast comes after the session was read again.
    await signIn(null);
    toasts.show('Your change was not saved. Try again.');
    expect([await shown(), toasts.message()]).toEqual([[], null]);
    await signIn(PIOTR);
    expect(await shown()).toEqual([]);
    toasts.show('More issues could not be loaded. Try again.');
    await signIn(ANNA);
    expect(await shown()).toEqual([]);
  });
  it('shows nothing after a sign-out', async () => {
    const { shown, session, toasts } = await setup();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    toasts.show('The issue was not added. Press Enter to try again.');
    await session.signOut();
    expect(await shown()).toEqual([]);
  });
  it('clears the message on every completed navigation', async () => {
    const { shown, toasts } = await setup();
    const router = TestBed.inject(Router);
    toasts.show('The issue was not added. Press Enter to try again.');
    await router.navigateByUrl('/projects/TWO');
    expect(await shown()).toEqual([]);
    toasts.show('More issues could not be loaded. Try again.');
    await router.navigateByUrl('/projects/TWO?page=2');
    expect(await shown()).toEqual([]);
  });
});
