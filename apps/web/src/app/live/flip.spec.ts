import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { liveDraw, measure, slide, tokenMs } from './flip';

/** A list of keyed rows whose places the spec sets. */
function rows(places: Record<string, number>): HTMLElement {
  const root = document.createElement('ol');
  for (const [key, top] of Object.entries(places)) {
    const li = document.createElement('li');
    li.dataset['key'] = key;
    li.innerHTML = `<a href="#${key}">${key}</a>`;
    li.getBoundingClientRect = () => ({ top, left: 0 }) as DOMRect;
    li.animate = vi.fn() as unknown as HTMLElement['animate'];
    root.append(li);
  }
  document.body.append(root);
  return root;
}

const motion = (reduce: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce') }));

describe('flip (live updates design, "How a change looks")', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('slides a row from where it stood, fades a new one in, and leaves a still one alone', () => {
    motion(false);
    const stood = measure(rows({ 'DSP-1': 0, 'DSP-2': 40 }));
    document.body.innerHTML = '';
    const after = rows({ 'DSP-2': 0, 'DSP-1': 40, 'DSP-3': 80 });
    slide(after, stood);
    const animated = (key: string) =>
      (after.querySelector(`[data-key="${key}"]`) as HTMLElement).animate as ReturnType<
        typeof vi.fn
      >;
    expect(animated('DSP-1').mock.calls[0]?.[0]).toEqual([
      { transform: 'translate(0px, -40px)' },
      { transform: 'none' },
    ]);
    expect(animated('DSP-3').mock.calls[0]?.[0]).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    const still = rows({ 'DSP-9': 0 });
    slide(still, measure(still));
    expect((still.firstElementChild as HTMLElement).animate).not.toHaveBeenCalled();
  });

  it('leaves a row an exit holds at its end where it is, so a live read inside its slide-out never pulls it back (board-card-390 review)', () => {
    motion(false);
    const stood = measure(rows({ 'DSP-1': 0, 'DSP-2': 40 }));
    document.body.innerHTML = '';
    const after = rows({ 'DSP-2': 0, 'DSP-1': 40 });
    const row = (key: string) => after.querySelector(`[data-key="${key}"]`) as HTMLElement;
    // DSP-1 slides out to the right and fades, held at its end (`fill: forwards`), as the board's leaving card at 390.
    row('DSP-1').getAnimations = () =>
      [{ effect: { getTiming: () => ({ fill: 'forwards' }) } }] as unknown as Animation[];
    // DSP-2 came in with a fade that fills both ways (entries, a deleted row), long done: it still slides.
    row('DSP-2').getAnimations = () =>
      [{ effect: { getTiming: () => ({ fill: 'both' }) } }] as unknown as Animation[];
    slide(after, stood);
    expect(row('DSP-1').animate).not.toHaveBeenCalled();
    expect(row('DSP-2').animate).toHaveBeenCalledTimes(1);
  });

  it('slides a keyed row inside another only by its own part of the move (minors line 225)', () => {
    motion(false);
    /** A fold at `top` holding a row at `inner`, both keyed, as Settings › Code's repositories. */
    const fold = (top: number, inner: number) => {
      const root = rows({ fold: top });
      const row = document.createElement('div');
      row.dataset['key'] = 'repo';
      row.getBoundingClientRect = () => ({ top: inner, left: 0 }) as DOMRect;
      row.animate = vi.fn() as unknown as HTMLElement['animate'];
      root.querySelector('[data-key="fold"]')!.append(row);
      return { root, row };
    };
    const stood = measure(fold(0, 20).root);
    document.body.innerHTML = '';
    // The fold moved down 40 and the row in it 50: the row plays only its own 10.
    const after = fold(40, 70);
    slide(after.root, stood);
    expect(vi.mocked(after.row.animate).mock.calls[0]?.[0]).toEqual([
      { transform: 'translate(0px, -10px)' },
      { transform: 'none' },
    ]);
    // Carried with the fold alone, it plays nothing.
    const still = fold(40, 60);
    slide(still.root, stood);
    expect(still.row.animate).not.toHaveBeenCalled();
  });

  it('moves nothing under reduced motion', () => {
    motion(true);
    const stood = measure(rows({ 'DSP-1': 0, 'DSP-2': 40 }));
    document.body.innerHTML = '';
    const after = rows({ 'DSP-2': 0, 'DSP-1': 40, 'DSP-3': 80 });
    slide(after, stood);
    for (const li of after.querySelectorAll('li')) expect(li.animate).not.toHaveBeenCalled();
  });

  it('gives focus back to the row that held it when it was drawn anew', () => {
    motion(true);
    const before = rows({ 'DSP-1': 0 });
    (before.querySelector('a') as HTMLElement).focus();
    const stood = measure(before);
    document.body.innerHTML = '';
    const after = rows({ 'DSP-1': 40 });
    slide(after, stood);
    expect(document.activeElement).toBe(after.querySelector('a'));
  });

  it('leaves focus the person moved out of the list meanwhile where it is (a toast’s Undo)', () => {
    motion(true);
    const before = rows({ 'DSP-1': 0 });
    (before.querySelector('a') as HTMLElement).focus();
    const stood = measure(before);
    const undo = document.createElement('button');
    document.body.append(undo);
    undo.focus();
    slide(before, stood);
    expect(document.activeElement).toBe(undo);
  });

  it('paints a live answer only once no row is lifted, so a drag started during the read is never painted under (review 2026-12-11)', async () => {
    vi.useFakeTimers();
    motion(true);
    const root = rows({ 'DSP-1': 0 });
    document.documentElement.classList.add('wl-dragging');
    const change = vi.fn();
    const drawn = liveDraw(root, TestBed.inject(Injector))(change);
    await vi.advanceTimersByTimeAsync(1000);
    expect(change).not.toHaveBeenCalled();
    document.documentElement.classList.remove('wl-dragging');
    await vi.advanceTimersByTimeAsync(400);
    expect(change).toHaveBeenCalledTimes(1);
    await drawn;
  });
});

describe('tokenMs', () => {
  afterEach(() => document.documentElement.style.removeProperty('--dur-slow'));

  it('reads a duration token in ms as the source writes it and in seconds as the build does, a zero as zero, else the fallback', () => {
    const style = document.documentElement.style;
    style.setProperty('--dur-slow', '280ms');
    expect(tokenMs('--dur-slow', 1)).toBe(280);
    style.setProperty('--dur-slow', '.28s');
    expect(tokenMs('--dur-slow', 1)).toBe(280);
    style.setProperty('--dur-slow', '0ms');
    expect(tokenMs('--dur-slow', 1)).toBe(0);
    style.removeProperty('--dur-slow');
    expect(tokenMs('--dur-slow', 1)).toBe(1);
  });
});
