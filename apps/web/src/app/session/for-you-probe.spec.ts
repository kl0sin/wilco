import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { ForYouProbe } from './for-you-probe';
import { SessionStore } from './session.store';
import { ANNA } from './testing';

@Component({ template: '' })
class Blank {}

const PROBE = '/api/v1/me/for-you/new';

/** The probe on the fixtures' Monday, 09:00, with fetch answering `answers` in turn (a function for one held open). */
function setUp(answers: (() => Promise<Response>)[], person: Me['user'] | null = ANNA.user) {
  vi.useFakeTimers({ now: new Date(2026, 10, 30, 9, 0), shouldClearNativeTimers: true });
  const who = signal(person);
  let next = 0;
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      (answers[Math.min(next++, answers.length - 1)] as () => Promise<Response>)(),
    );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: SessionStore, useValue: { person: who } },
    ],
  });
  const probe = TestBed.inject(ForYouProbe);
  const asked = () => fetch.mock.calls.filter(([url]) => url === PROBE).length;
  const settle = async () => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  };
  return { probe, who, asked, settle, router: TestBed.inject(Router) };
}

const says = (value: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify({ new: value }), { status: 200 }));
const fails = () => Promise.resolve(new Response('{}', { status: 500 }));
const throws = () => Promise.reject(new TypeError('Failed to fetch'));

function returnToTab(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('ForYouProbe (design "The mark on the sidebar\'s row")', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    returnToTab('visible');
  });

  it('asks once the session is known, and lights the mark on a yes', async () => {
    const { probe, asked, settle } = setUp([says(true)]);
    await settle();
    expect(asked()).toBe(1);
    expect(probe.isNew()).toBe(true);
  });

  it('asks nothing while nobody is signed in, and asks when someone signs in', async () => {
    const { who, asked, settle, probe } = setUp([says(true)], null);
    await settle();
    expect(asked()).toBe(0);
    who.set(ANNA.user);
    await settle();
    expect([asked(), probe.isNew()]).toEqual([1, true]);
  });

  it('asks again on a completed navigation at most once a minute, and never by a timer', async () => {
    const { router, asked, settle } = setUp([says(false)]);
    await settle();
    await router.navigateByUrl('/projects/DSP');
    await settle();
    expect(asked()).toBe(1);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(asked()).toBe(1);
    await router.navigateByUrl('/projects/DPF');
    await settle();
    expect(asked()).toBe(2);
    await router.navigateByUrl('/ideas');
    await settle();
    expect(asked()).toBe(2);
  });

  it('asks on a return to the tab at most once a minute, never when the tab is hidden', async () => {
    const { asked, settle } = setUp([says(false)]);
    await settle();
    await vi.advanceTimersByTimeAsync(60_000);
    returnToTab('hidden');
    await settle();
    expect(asked()).toBe(1);
    returnToTab('visible');
    await settle();
    expect(asked()).toBe(2);
    returnToTab('visible');
    await settle();
    expect(asked()).toBe(2);
  });

  it('is cleared by the page, and drops an answer asked before the clear', async () => {
    let held!: (response: Response) => void;
    const late = () => new Promise<Response>((resolve) => (held = resolve));
    const { probe, router, settle } = setUp([says(true), late]);
    await settle();
    expect(probe.isNew()).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    await router.navigateByUrl('/for-you');
    await settle();
    probe.cleared();
    expect(probe.isNew()).toBe(false);
    held(new Response(JSON.stringify({ new: true }), { status: 200 }));
    await settle();
    expect(probe.isNew()).toBe(false);
  });

  it('leaves the mark as it was on a failure, a request that throws or an answer it cannot read', async () => {
    const { probe, router, settle } = setUp([says(true), fails, throws, says('yes')]);
    await settle();
    for (const url of ['/a', '/b', '/c']) {
      await vi.advanceTimersByTimeAsync(60_000);
      await router.navigateByUrl(url);
      await settle();
      expect(probe.isNew()).toBe(true);
    }
  });

  it('owes one ask for a nudge inside the 15 s and makes it when they are up, so a mention right after another change still lights the mark (review 2026-12-11)', async () => {
    const { probe, asked, settle } = setUp([says(false), says(false), says(true)]);
    await settle();
    await probe.nudged();
    await vi.advanceTimersByTimeAsync(5000);
    await probe.nudged();
    await probe.nudged();
    expect(asked()).toBe(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect([asked(), probe.isNew()]).toEqual([3, true]);
  });

  it('asks on a live nudge at most once every 15 s, beside the minute of navigations', async () => {
    const { probe, asked, settle } = setUp([says(false), says(true)]);
    await settle();
    expect(asked()).toBe(1);
    await probe.nudged();
    await settle();
    expect([asked(), probe.isNew()]).toEqual([2, true]);
    await probe.nudged();
    await vi.advanceTimersByTimeAsync(10_000);
    await probe.nudged();
    expect(asked()).toBe(2);
    await vi.advanceTimersByTimeAsync(5000);
    await probe.nudged();
    expect(asked()).toBe(3);
  });
});
