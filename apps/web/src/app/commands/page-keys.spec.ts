import { opensOnKey } from './page-keys';
import { previewDialog } from './preview-ref';

/** A screen with an issue page and a frame over it (issue preview design, call 36): the page's part, the frame's part, a list row outside both. */
function screen() {
  document.body.innerHTML = `
    <main>
      <ul><li><a class="row" href="/issues/DSP-224">DSP-224</a></li></ul>
      <section class="page-part"><button class="page-button">Edit</button></section>
      <section class="frame" data-key-holder>
        <section class="frame-part"><button class="frame-button">Edit</button></section>
      </section>
    </main>`;
  const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
  return {
    page: find('.page-part'),
    frame: find('.frame-part'),
    row: find('.row'),
    pageButton: find('.page-button'),
    frameButton: find('.frame-button'),
  };
}

/** A key pressed with focus on `target` (the body when nothing is focused). */
const key = (target: Element, letter: string) => {
  const event = new KeyboardEvent('keydown', { key: letter, bubbles: true });
  Object.defineProperty(event, 'target', { value: target });
  return event;
};

describe('opensOnKey, by holder (issue preview plan, task 1b.3)', () => {
  afterEach(() => document.body.replaceChildren());

  // R (For you plan, task 2b.3) is the For you page's own, asked with the page's holder.
  // X (For you plan, task 4c.3): Nothing to answer, asked like F by the page's holder and each frame's.
  for (const letter of ['e', 'l', 'a', 'r', 'f', 'x']) {
    it(`answers ${letter.toUpperCase()} for the page's part with focus on the page or nowhere, not the frame's`, () => {
      const { page, frame, pageButton } = screen();
      expect([
        opensOnKey(key(document.body, letter), 0, letter, page),
        opensOnKey(key(pageButton, letter), 0, letter, page),
        opensOnKey(key(document.body, letter), 0, letter, frame),
        opensOnKey(key(pageButton, letter), 0, letter, frame),
      ]).toEqual([true, true, false, false]);
    });

    it(`answers ${letter.toUpperCase()} for the frame's part with focus in the frame, never the page's`, () => {
      const { page, frame, frameButton } = screen();
      expect([
        opensOnKey(key(frameButton, letter), 0, letter, frame),
        opensOnKey(key(frameButton, letter), 0, letter, page),
      ]).toEqual([true, false]);
    });
  }

  it('leaves a key on a list row to the page’s parts alone: a frame’s part is silent there', () => {
    const { page, frame, row } = screen();
    expect([
      opensOnKey(key(row, 'e'), 0, 'e', frame),
      opensOnKey(key(row, 'e'), 0, 'e', page),
    ]).toEqual([false, true]);
  });

  // For you design call 51: one press is never claimed by two holders, so a key added to a page and to a frame never both answer. Which files claim each letter is kept by scripts/ui-boundaries.test.mjs, which reads the app's source.
  it('never lets the page’s part and the frame’s part both answer one press, for any key and any focus', () => {
    const { page, frame, row, pageButton, frameButton } = screen();
    for (const letter of ['c', 'e', 'l', 'a', 'j', 'k', 'r', 'f', 'x', 'n'])
      for (const focus of [document.body, row, pageButton, frameButton]) {
        const event = key(focus, letter);
        const claims = [opensOnKey(event, 0, letter, page), opensOnKey(event, 0, letter, frame)];
        expect(claims.filter(Boolean).length, `${letter} on ${focus.className}`).toBe(1);
      }
  });

  it('stays silent while a dialog is open, in any holder, as before', () => {
    const { page, frame, frameButton } = screen();
    expect([
      opensOnKey(key(document.body, 'e'), 1, 'e', page),
      opensOnKey(key(frameButton, 'e'), 1, 'e', frame),
    ]).toEqual([false, false]);
  });

  it('answers without a holder check when the caller names none (C for New issue)', () => {
    const { frameButton } = screen();
    expect(opensOnKey(key(frameButton, 'c'), 0)).toBe(true);
  });

  // Issue preview plan, task 2a.3: the pane is a holder around the issue's own, so its head and surface share the issue's keys.
  it('answers a part of the issue in a frame with focus on the frame’s own surface or head, not the page’s', () => {
    document.body.innerHTML = `
      <main>
        <section class="page-part"><button>Edit</button></section>
        <section class="pane" data-key-holder tabindex="-1">
          <header><button class="open">Open</button></header>
          <div class="work" data-key-holder><section class="frame-part"></section></div>
        </section>
      </main>`;
    const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
    expect([
      opensOnKey(key(find('.pane'), 'e'), 0, 'e', find('.frame-part')),
      opensOnKey(key(find('.open'), 'e'), 0, 'e', find('.frame-part')),
      opensOnKey(key(find('.pane'), 'e'), 0, 'e', find('.page-part')),
    ]).toEqual([true, true, false]);
  });

  // Issue preview plan, task 3.1: inside the board's modal E, L and A answer for its parts; any other dialog, a menu over it, and C (which names no holder) still refuse.
  describe('inside the board’s modal', () => {
    afterEach(() => previewDialog.set(null));

    function modal() {
      document.body.innerHTML = `
        <main><button class="board">Board</button></main>
        <div class="cdk-overlay-container">
          <div class="cdk-overlay-pane modal-pane">
            <div role="dialog" aria-modal="true">
              <section class="modal" data-key-holder tabindex="-1">
                <button class="open">Open</button>
                <div data-key-holder><section class="part"><button class="edit">Edit</button></section></div>
              </section>
            </div>
          </div>
          <div class="cdk-overlay-pane menu-pane"><div role="menu"><button class="item">Item</button></div></div>
        </div>`;
      const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
      previewDialog.set({ overlayRef: { overlayElement: find('.modal-pane') } } as never);
      return find;
    }

    it('answers E, L, A, F and X for its parts with focus on the dialog element, its head or its parts', () => {
      const find = modal();
      expect(
        ['e', 'l', 'a', 'f', 'x'].flatMap((letter) => [
          opensOnKey(key(find('.modal'), letter), 1, letter, find('.part')),
          opensOnKey(key(find('.open'), letter), 1, letter, find('.part')),
          opensOnKey(key(find('.edit'), letter), 1, letter, find('.part')),
        ]),
      ).toEqual(Array(15).fill(true));
    });

    it('refuses with another dialog over it, in a menu over it, for a part outside it, and for C', () => {
      const find = modal();
      expect([
        opensOnKey(key(find('.modal'), 'e'), 2, 'e', find('.part')),
        opensOnKey(key(find('.item'), 'e'), 1, 'e', find('.part')),
        opensOnKey(key(find('.modal'), 'e'), 1, 'e', find('.board')),
        opensOnKey(key(find('.modal'), 'c'), 1),
      ]).toEqual([false, false, false, false]);
    });

    it('refuses every key once the modal has closed', () => {
      const find = modal();
      previewDialog.set(null);
      expect(opensOnKey(key(find('.modal'), 'e'), 0, 'e', find('.part'))).toBe(false);
    });
  });
});
