import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastService } from '../toasts/toast.service';
import { ClickChoice } from './click-choice';
import { SessionClient } from './session.client';
import { SessionStore } from './session.store';
import { ANNA, PIOTR } from './testing';

async function setup(me = ANNA) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  return { choice: TestBed.inject(ClickChoice), toasts: TestBed.inject(ToastService) };
}

describe('ClickChoice (issue preview plan, task 2b.2)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('is “Shows a preview” by default, with nothing stored', async () => {
    const { choice } = await setup();
    expect([choice.value(), localStorage.getItem(`wilco.click:${ANNA.user.id}`)]).toEqual([
      'preview',
      null,
    ]);
  });

  it('keeps “Opens the page” for this person only, and clears it for the default', async () => {
    const { choice } = await setup();
    choice.set('page');
    const kept = [choice.value(), localStorage.getItem(`wilco.click:${ANNA.user.id}`)];
    choice.set('preview');
    expect([...kept, choice.value(), localStorage.getItem(`wilco.click:${ANNA.user.id}`)]).toEqual([
      'page',
      'page',
      'preview',
      null,
    ]);
  });

  it('reads another person’s value as theirs: a choice made by one person is not changed for another', async () => {
    localStorage.setItem(`wilco.click:${ANNA.user.id}`, 'page');
    const { choice } = await setup(PIOTR);
    expect(choice.value()).toBe('preview');
  });

  it('follows a change made in another tab (the storage event)', async () => {
    const { choice } = await setup();
    expect(choice.value()).toBe('preview');
    localStorage.setItem(`wilco.click:${ANNA.user.id}`, 'page');
    window.dispatchEvent(new StorageEvent('storage', { key: `wilco.click:${ANNA.user.id}` }));
    expect(choice.value()).toBe('page');
  });

  it('reads the default and changes nothing when storage throws', async () => {
    const { choice } = await setup();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => choice.set('page')).not.toThrow();
    expect(choice.value()).toBe('preview');
  });

  it('says a person’s change in the done toast with Undo, which puts the last value back and takes the toast away', async () => {
    const { choice, toasts } = await setup();
    choice.change('page');
    const said = [toasts.message(), choice.value()];
    toasts.current()?.action?.run();
    expect([...said, choice.value(), toasts.message()]).toEqual([
      'A click on an issue now opens its page. Space or Alt-click still shows the preview.',
      'page',
      'preview',
      null,
    ]);
    choice.change('page');
    choice.change('preview');
    expect(toasts.message()).toBe('A click on an issue now shows a preview.');
  });
});
