import { opensOnKey } from './page-keys';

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

  for (const letter of ['e', 'l', 'a']) {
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
});
