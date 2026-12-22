import { ApplicationRef, Component } from '@angular/core';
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
  it('swaps a replaced message in the same element, without a second toast', async () => {
    const { el, shown, toasts } = await setup();
    toasts.show('Your change was not saved. Try again.');
    await shown();
    const first = el.querySelector('[role="alert"]');
    toasts.show('More issues could not be loaded. Try again.');
    expect(await shown()).toEqual(['More issues could not be loaded. Try again.']);
    expect(el.querySelector('[role="alert"]')).toBe(first);
  });
  it('says a failure as an alert and a confirmation as a status, and swaps the role in place', async () => {
    const { el, toasts } = await setup();
    const roles = async () => {
      await TestBed.inject(ApplicationRef).whenStable();
      return [...el.querySelectorAll('[role]')].map((node) => [
        node.getAttribute('role'),
        node.querySelector('p')?.textContent?.trim(),
      ]);
    };
    toasts.show('FLT-449 moved to Done.', 'done');
    expect(await roles()).toEqual([['status', 'FLT-449 moved to Done.']]);
    toasts.show('Your change was not saved. Try again.');
    expect(await roles()).toEqual([['alert', 'Your change was not saved. Try again.']]);
  });
  it('says a name after the words in the mono face, one space between, none at either end', async () => {
    const { el, toasts } = await setup();
    toasts.show(
      'Copied the branch name',
      'done',
      undefined,
      undefined,
      'feature/dsp-224-keep-the-map-tiles',
    );
    await TestBed.inject(ApplicationRef).whenStable();
    const p = el.querySelector('[role="status"] p');
    expect([p?.textContent, p?.querySelector('.mono')?.textContent]).toEqual([
      'Copied the branch name feature/dsp-224-keep-the-map-tiles',
      'feature/dsp-224-keep-the-map-tiles',
    ]);
    toasts.show('FLT-449 moved to Done.', 'done');
    await TestBed.inject(ApplicationRef).whenStable();
    expect(el.querySelector('[role="status"] p')?.textContent).toBe('FLT-449 moved to Done.');
  });
  // "… on DSP-" / "51 …" at 390 (minors round review, minor 4): each key in a run that does not wrap.
  it('keeps each issue key of its words in one piece', async () => {
    const { el, toasts } = await setup();
    toasts.show('Lena P. wrote again on DSP-51; it waits for the team.');
    await TestBed.inject(ApplicationRef).whenStable();
    const p = el.querySelector('[role="alert"] p');
    expect([
      p?.textContent,
      [...(p?.querySelectorAll('app-whole-keys .key') ?? [])].map((key) => key.textContent),
    ]).toEqual(['Lena P. wrote again on DSP-51; it waits for the team.', ['DSP-51']]);
  });
  it('lets the failure Dismiss button close a confirmation too', async () => {
    const { el, toasts } = await setup();
    toasts.show('FLT-449 moved to Done.', 'done');
    await TestBed.inject(ApplicationRef).whenStable();
    el.querySelector<HTMLButtonElement>('[role="status"] button')?.click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect([el.querySelector('[role]'), toasts.message()]).toEqual([null, null]);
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
  it('offers an action as a button before Dismiss, which runs it and goes with the toast', async () => {
    const { el, toasts } = await setup();
    const stable = () => TestBed.inject(ApplicationRef).whenStable();
    const buttons = () =>
      [...el.querySelectorAll<HTMLButtonElement>('[role="status"] button')].map((b) =>
        b.textContent?.trim(),
      );
    const run = vi.fn();
    toasts.show('Moved DSP-12 to Review.', 'done', undefined, { label: 'Undo', run });
    await stable();
    expect(buttons()).toEqual(['Undo', 'Dismiss']);
    el.querySelector<HTMLButtonElement>('[role="status"] button')?.click();
    expect(run).toHaveBeenCalledTimes(1);
    // A later move takes the offer back and keeps what the toast says.
    toasts.show('Moved DSP-12 to Review.', 'done', undefined, { label: 'Undo', run });
    toasts.withdraw();
    await stable();
    expect([buttons(), toasts.message()]).toEqual([['Dismiss'], 'Moved DSP-12 to Review.']);
    toasts.show('Moved DSP-14 to Done.', 'done', undefined, { label: 'Undo', run });
    toasts.show('Moved DSP-15 to Done.', 'done');
    await stable();
    expect(buttons()).toEqual(['Dismiss']);
  });
});
