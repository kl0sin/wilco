import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { reordering, withReorderMotion } from './reorder-motion';

interface Options {
  update: () => void;
  types: string[];
}

/** A view transition as the browser runs it: the update a moment later, `finished` after it, or a failed update. */
function fakeTransitions(fail = false) {
  // A browser whose view transitions take types (the reorder type keeps the page fade off the slide).
  vi.stubGlobal('ViewTransition', { prototype: { types: null } });
  const started: Options[] = [];
  const finish: (() => void)[] = [];
  Object.assign(document, {
    startViewTransition: (options: Options) => {
      started.push(options);
      const updated = Promise.resolve().then(() => {
        options.update();
        if (fail) throw new Error('update failed');
      });
      const finished = new Promise<void>((resolve, reject) => {
        finish.push(() => void updated.then(resolve, reject));
      });
      return { finished, updateCallbackDone: updated, ready: updated };
    },
  });
  return { started, finish: () => finish.splice(0).forEach((done) => done()) };
}

describe('withReorderMotion', () => {
  let appRef: ApplicationRef;
  beforeEach(() => {
    appRef = TestBed.inject(ApplicationRef);
  });
  afterEach(() => {
    delete (document as { startViewTransition?: unknown }).startViewTransition;
    vi.unstubAllGlobals();
  });

  it('runs the change at once under reduced motion, and names no list', async () => {
    const { started } = fakeTransitions();
    const change = vi.fn();
    await withReorderMotion(change, appRef, true, ['backlog']);
    expect(change).toHaveBeenCalledTimes(1);
    expect(started).toEqual([]);
    expect(reordering().size).toBe(0);
  });

  it('runs the change at once without startViewTransition', async () => {
    const change = vi.fn();
    await withReorderMotion(change, appRef, false, ['backlog']);
    expect(change).toHaveBeenCalledTimes(1);
    expect(reordering().size).toBe(0);
  });

  it('runs the change at once where view transitions take no types, which would throw on the options form', async () => {
    // Safari 18.0 and 18.1: startViewTransition takes the update callback only.
    const start = vi.fn((update: unknown) => {
      if (typeof update !== 'function') throw new TypeError('not a function');
      return { finished: Promise.resolve() };
    });
    Object.assign(document, { startViewTransition: start });
    vi.stubGlobal('ViewTransition', { prototype: {} });
    const change = vi.fn();
    await withReorderMotion(change, appRef, false, ['backlog']);
    expect(change).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(reordering().size).toBe(0);
  });

  it('starts the transition with the type reorder, so the page transition keeps out of it', async () => {
    const { started, finish } = fakeTransitions();
    const change = vi.fn();
    const done = withReorderMotion(change, appRef, false, ['backlog']);
    await Promise.resolve();
    expect(started.map((options) => options.types)).toEqual([['reorder']]);
    expect(change).not.toHaveBeenCalled();
    finish();
    await done;
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('names only the lists the move touches while it runs and clears them after, also when it fails', async () => {
    const { finish } = fakeTransitions();
    const done = withReorderMotion(() => undefined, appRef, false, ['backlog', '14']);
    expect([...reordering()]).toEqual(['backlog', '14']);
    await Promise.resolve();
    finish();
    await done;
    expect(reordering().size).toBe(0);
    delete (document as { startViewTransition?: unknown }).startViewTransition;
    const failing = fakeTransitions(true);
    const broken = withReorderMotion(() => undefined, appRef, false, ['15']);
    expect([...reordering()]).toEqual(['15']);
    await Promise.resolve();
    failing.finish();
    await broken.catch(() => undefined);
    expect(reordering().size).toBe(0);
  });

  it('keeps a list named until the last of two overlapping moves ends', async () => {
    const { finish } = fakeTransitions();
    const first = withReorderMotion(() => undefined, appRef, false, ['backlog']);
    await Promise.resolve();
    let resolveSecond = () => undefined as void;
    Object.assign(document, {
      startViewTransition: (options: Options) => {
        const updated = Promise.resolve().then(options.update);
        const finished = new Promise<void>((resolve) => (resolveSecond = resolve));
        return { finished, updateCallbackDone: updated, ready: updated };
      },
    });
    const second = withReorderMotion(() => undefined, appRef, false, ['backlog', '14']);
    await Promise.resolve();
    finish();
    await first;
    expect([...reordering()].sort()).toEqual(['14', 'backlog']);
    resolveSecond();
    await second;
    expect(reordering().size).toBe(0);
  });

  it('renders the names before the transition takes its first picture, also when asked during a render', async () => {
    const { started } = fakeTransitions();
    const tick = vi.spyOn(appRef, 'tick');
    void withReorderMotion(() => undefined, appRef, false, ['backlog']);
    // Not inside the caller's turn, which may be a render.
    expect(tick).not.toHaveBeenCalled();
    await Promise.resolve();
    expect([tick.mock.calls.length, started.length]).toEqual([1, 1]);
  });
});
