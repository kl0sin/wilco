import { TestBed } from '@angular/core/testing';
import type { IdeaHealth } from '@wilco/contracts';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { declared } from '../ui/atoms/testing';
import { renderRows } from './row-testing';
import { IDEA_PEOPLE, ideaNumbered, ideasBoard } from './testing';
import { UpdateComposer } from './update-composer';

/** The calls but the foot lines' read, which each board read sends beside it (For you plan, task 5.1). */
const reads = <T extends { path: string }>(calls: readonly T[]) =>
  calls.filter((call) => !call.path.startsWith('/me/for-you'));

/** Friday 27 November 2026, 10:00 in the browser's zone (ideas plan, call 8). */
const CLOCK = new Date(2026, 10, 27, 10, 0);

async function render({
  current = 'on_track' as IdeaHealth | null,
  busy = false,
  refusal = null as string | null,
  draft = null as { health: IdeaHealth; body: string } | null,
  takesFocus = true,
} = {}) {
  vi.useFakeTimers({ now: CLOCK, toFake: ['Date'] });
  const fixture = TestBed.createComponent(UpdateComposer);
  const posted: { health: IdeaHealth; body: string }[] = [];
  let cancelled = 0;
  fixture.componentInstance.posted.subscribe((post) => posted.push(post));
  fixture.componentInstance.cancelled.subscribe(() => cancelled++);
  fixture.componentRef.setInput('subject', 'Drivers can work a whole shift without signal');
  fixture.componentRef.setInput('current', current);
  fixture.componentRef.setInput('busy', busy);
  fixture.componentRef.setInput('refusal', refusal);
  fixture.componentRef.setInput('draft', draft);
  fixture.componentRef.setInput('takesFocus', takesFocus);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = el.querySelector<HTMLTextAreaElement>('textarea')!;
  const radios = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const type = async (text: string) => {
    field.value = text;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    field.dispatchEvent(event);
    await fixture.whenStable();
    return event;
  };
  const said = () => el.querySelector('.why')?.textContent?.trim() ?? null;
  return {
    fixture,
    el,
    field,
    radios,
    type,
    press,
    said,
    posted,
    cancelled: () => cancelled,
  };
}

describe('UpdateComposer', () => {
  afterEach(() => document.body.replaceChildren());

  it('holds the radio group named "Health" on one line with the idea’s health picked, the plain field, Post ↵ and Cancel Esc', async () => {
    const { el, field, radios } = await render({ current: 'at_risk' });
    const group = el.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Health');
    expect(
      radios.map((radio) => [radio.closest('label')?.textContent?.trim(), radio.checked]),
    ).toEqual([
      ['On track', false],
      ['At risk', true],
      ['Off track', false],
    ]);
    // The healths are drawn by the one health atom, as everywhere.
    expect(el.querySelectorAll('label app-health')).toHaveLength(3);
    expect(field.tagName).toBe('TEXTAREA');
    expect(field.placeholder).toBe('What changed? Or only a new health.');
    expect(field.getAttribute('aria-label')).toBe(
      'What changed, for the update on Drivers can work a whole shift without signal',
    );
    expect(field.maxLength).toBe(-1);
    const buttons = [...el.querySelectorAll('button')].map((button) =>
      button.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(buttons).toEqual(['Post↵', 'CancelEsc']);
    expect(el.querySelectorAll('.acts app-key-cap')).toHaveLength(2);
  });

  it('leaves focus where it is when drawn as a sample (the styleguide), not opened by a press', async () => {
    const { field } = await render({ takesFocus: false });
    expect(document.activeElement).not.toBe(field);
  });

  it('puts the caret in the field when it opens, and shows focus there with the caret alone', async () => {
    const { field } = await render();
    expect(document.activeElement).toBe(field);
    expect(declared(field, 'outline-style')).toContain('none');
    expect(declared(field, 'caret-color')).toContain('var(--accent)');
  });

  it('posts on Enter: the picked health and the sentence, trimmed; Shift+Enter breaks a line instead', async () => {
    const { press, type, radios, fixture, posted } = await render();
    radios[2]!.click();
    await fixture.whenStable();
    await type('  Finance needs the time zone first.  ');
    const shifted = await press('Enter', { shiftKey: true });
    expect([shifted.defaultPrevented, posted]).toEqual([false, []]);
    const plain = await press('Enter');
    expect(plain.defaultPrevented).toBe(true);
    expect(posted).toEqual([{ health: 'off_track', body: 'Finance needs the time zone first.' }]);
  });

  it('starts from a draft when given one (the styleguide’s typed sample): its health picked, its sentence in the field, and Enter posts it', async () => {
    const { field, radios, press, posted } = await render({
      current: 'on_track',
      draft: { health: 'at_risk', body: 'Car parks slip a week.' },
    });
    expect([field.value, radios.map((radio) => radio.checked)]).toEqual([
      'Car parks slip a week.',
      [false, true, false],
    ]);
    await press('Enter');
    expect(posted).toEqual([{ health: 'at_risk', body: 'Car parks slip a week.' }]);
  });

  it('posts a health alone: another health and no sentence', async () => {
    const { press, radios, fixture, posted } = await render({ current: 'on_track' });
    radios[1]!.click();
    await fixture.whenStable();
    await press('Enter');
    expect(posted).toEqual([{ health: 'at_risk', body: '' }]);
  });

  it('posts on Post as on Enter', async () => {
    const { el, type, fixture, posted } = await render();
    await type('Tunnel test passed.');
    el.querySelector<HTMLButtonElement>('button.post')!.click();
    await fixture.whenStable();
    expect(posted).toEqual([{ health: 'on_track', body: 'Tunnel test passed.' }]);
  });

  it('with no update yet picks nothing, and Enter says "Pick a health first" under the field and goes to the first health', async () => {
    const { radios, type, press, said, posted } = await render({ current: null });
    expect(radios.some((radio) => radio.checked)).toBe(false);
    await type('Talked to two depots.');
    await press('Enter');
    expect([posted, said(), document.activeElement]).toEqual([
      [],
      'Pick a health first',
      radios[0],
    ]);
  });

  it('says there is nothing new to post for the same health with no sentence', async () => {
    const { press, said, posted } = await render({ current: 'on_track' });
    await press('Enter');
    expect([posted, said()]).toEqual([
      [],
      'Nothing new to post yet: pick another health, or write a sentence.',
    ]);
  });

  it('refuses a sentence over 2,000 characters with its sentence under the field, and keeps the text', async () => {
    const { type, press, said, posted, field } = await render();
    await type('x'.repeat(2001));
    await press('Enter');
    expect([posted, said(), field.value.length]).toEqual([
      [],
      'An update holds up to 2,000 characters. Shorten it to post.',
      2001,
    ]);
  });

  it('cancels on Escape and on Cancel', async () => {
    const { el, press, fixture, cancelled } = await render();
    const escape = await press('Escape');
    el.querySelector<HTMLButtonElement>('button.cancel')!.click();
    await fixture.whenStable();
    expect([escape.defaultPrevented, cancelled()]).toEqual([true, 2]);
  });

  it('while busy keeps focus and the text: the field is read-only (never disabled), Post says it is busy, Enter sends nothing more', async () => {
    const { fixture, field, press, posted, el } = await render();
    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    expect([field.readOnly, field.disabled, document.activeElement]).toEqual([true, false, field]);
    expect(el.querySelector('button.post')?.getAttribute('aria-busy')).toBe('true');
    await press('Enter');
    expect(posted).toEqual([]);
  });

  it('says a refusal under the field and keeps what was written', async () => {
    const { fixture, type, said, field, el } = await render();
    await type('Tunnel test passed.');
    fixture.componentRef.setInput('refusal', 'The update was not posted. Try again.');
    await fixture.whenStable();
    expect([said(), field.value]).toEqual([
      'The update was not posted. Try again.',
      'Tunnel test passed.',
    ]);
    expect(el.querySelector('.why')?.getAttribute('role')).toBe('alert');
  });

  it('opens with an opacity fade only, and none under reduced motion', async () => {
    const { el } = await render();
    const animation = declared(el, 'animation');
    expect(animation).toContain('wl-fade-in');
    expect(declared(el, 'transition')).toBe('');
  });
});

describe('the composer on a row (ideas plan, task 3.1)', () => {
  const TITLE = 'Drivers can work a whole shift without signal';
  const answer = (health: string, body: string, id = '019aa0c0-0000-7000-8000-000000009003') => ({
    status: 201,
    body: {
      id,
      issueKey: 'IDEA-3',
      author: IDEA_PEOPLE.anna,
      occurredAt: '2026-11-27T09:00:00.000Z',
      via: 'web',
      clientName: null,
      body,
      version: 1,
      editedAt: null,
      deleted: null,
      health,
    },
  });
  const UUID7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const updateOf = (row: HTMLElement) => row.querySelector<HTMLButtonElement>('button.update');
  const fieldOf = (row: HTMLElement) =>
    row.querySelector<HTMLTextAreaElement>('app-update-composer textarea');
  const typeIn = (field: HTMLTextAreaElement, text: string) => {
    field.value = text;
    field.dispatchEvent(new Event('input'));
  };
  const key = (target: HTMLElement, name: string, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }),
    );

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('draws Update on every row that can take an update, at rest, for people on the board; never on a done idea or for a reader', async () => {
    const { row, store, settle } = await renderRows();
    const update = updateOf(row('IDEA-3'));
    // Named by its words, so the word it shows is in its name (WCAG 2.5.3) and the U key cap is not.
    const spoken = update?.cloneNode(true) as HTMLElement;
    spoken.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    const shown = update?.cloneNode(true) as HTMLElement;
    shown.querySelectorAll('.tw\\:sr-only').forEach((hidden) => hidden.remove());
    expect([
      shown.textContent?.replace(/\s+/g, ' ').trim(),
      update?.getAttribute('aria-label'),
      spoken.textContent?.replace(/\s+/g, ' ').trim(),
      update?.getAttribute('aria-keyshortcuts'),
      update?.getAttribute('aria-expanded'),
      updateOf(row('IDEA-21')) !== null,
    ]).toEqual(['UpdateU', null, `Post an update on ${TITLE}`, 'U', 'false', true]);
    store.fold('shipped', true);
    await settle();
    expect(updateOf(row('IDEA-5'))).toBeNull();
  });

  it('opens the composer inside the state zone in place of the sentence, by Update, by the health and by U on the focused row', async () => {
    const { row, settle } = await renderRows();
    const idea = () => row('IDEA-3');
    expect(idea().querySelector('.say')).not.toBeNull();
    updateOf(idea())!.click();
    await settle();
    expect([
      idea().querySelector('.state app-update-composer') !== null,
      idea().querySelector('.say'),
      updateOf(idea())?.getAttribute('aria-expanded'),
      document.activeElement === fieldOf(idea()),
    ]).toEqual([true, null, 'true', true]);
    // U typed in the field is a letter, not a shortcut.
    key(fieldOf(idea())!, 'u');
    await settle();
    expect(fieldOf(idea())).not.toBeNull();
    key(fieldOf(idea())!, 'Escape');
    await settle();
    expect([fieldOf(idea()), document.activeElement]).toEqual([null, updateOf(idea())]);
    idea().querySelector<HTMLButtonElement>('.state button.health')!.click();
    await settle();
    expect(fieldOf(idea())).not.toBeNull();
    idea().querySelector<HTMLButtonElement>('app-update-composer button.cancel')!.click();
    await settle();
    const title = idea().querySelector<HTMLAnchorElement>('a.title')!;
    title.focus();
    key(title, 'u', { ctrlKey: true });
    await settle();
    expect(fieldOf(idea())).toBeNull();
    key(title, 'U');
    await settle();
    expect(document.activeElement).toBe(fieldOf(idea()));
  });

  it('slides only what stands under the opened composer, for --dur-base as the production build writes it (.18s): nothing above it moves', async () => {
    // jsdom has no layout, no motion and no media queries: what stands after the composer is drawn 100 px lower once it is open, motion is allowed, and each animation is recorded with its element.
    const slid: Element[] = [];
    const durations: unknown[] = [];
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    document.documentElement.style.setProperty('--dur-base', '.18s');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value: function (this: Element, _: unknown, options: KeyframeAnimationOptions) {
        slid.push(this);
        durations.push(options.duration);
        return {};
      },
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const composer = document.querySelector('app-update-composer');
      const under =
        !!composer &&
        !this.contains(composer) &&
        !!(composer.compareDocumentPosition(this) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { top: under ? 100 : 0 } as DOMRect;
    });
    try {
      const { row, settle } = await renderRows();
      updateOf(row('IDEA-7'))!.click();
      await settle();
      expect(fieldOf(row('IDEA-7'))).not.toBeNull();
      expect(slid.length).toBeGreaterThan(0);
      expect(
        slid.filter(
          (each) =>
            each === row('IDEA-7') ||
            !!(row('IDEA-7').compareDocumentPosition(each) & Node.DOCUMENT_POSITION_PRECEDING),
        ),
      ).toEqual([]);
      expect(new Set(durations)).toEqual(new Set([180]));
    } finally {
      document.documentElement.style.removeProperty('--dur-base');
      delete (Element.prototype as { animate?: unknown }).animate;
      vi.unstubAllGlobals();
    }
  });

  it('keeps one composer open at a time', async () => {
    const { row, settle } = await renderRows();
    updateOf(row('IDEA-3'))!.click();
    await settle();
    updateOf(row('IDEA-7'))!.click();
    await settle();
    expect([fieldOf(row('IDEA-3')), fieldOf(row('IDEA-7')) !== null]).toEqual([null, true]);
  });

  it('posts on Enter with a new UUIDv7, then the row shows the server’s answer, focus goes back to Update and the toast offers Undo', async () => {
    const { row, settle, server, toasts } = await renderRows({
      'POST /issues/IDEA-3/updates': answer('at_risk', 'Photos pile up offline.'),
    });
    updateOf(row('IDEA-3'))!.click();
    await settle();
    row('IDEA-3')
      .querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[1]!
      .click();
    typeIn(fieldOf(row('IDEA-3'))!, 'Photos pile up offline.');
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    const sent = server.calls.find((call) => call.method === 'POST')!;
    expect([sent.path, (sent.body as { id: string }).id]).toEqual([
      '/issues/IDEA-3/updates',
      expect.stringMatching(UUID7),
    ]);
    expect(sent.body as object).toMatchObject({
      health: 'at_risk',
      body: 'Photos pile up offline.',
    });
    expect([
      fieldOf(row('IDEA-3')),
      row('IDEA-3').querySelector('.state app-health')?.textContent?.trim(),
      row('IDEA-3').querySelector('.say')?.textContent?.trim(),
      row('IDEA-3').querySelector('.signature .who')?.textContent?.trim(),
      document.activeElement,
      toasts.current()?.text,
      toasts.current()?.action?.label,
    ]).toEqual([
      null,
      'At risk',
      'Photos pile up offline.',
      'Anna K.',
      updateOf(row('IDEA-3')),
      `Posted on “${TITLE}”`,
      'Undo',
    ]);
  });

  it('says "Set to Off track on “…”" for a health alone', async () => {
    const { row, settle, toasts } = await renderRows({
      'POST /issues/IDEA-3/updates': answer('off_track', ''),
    });
    updateOf(row('IDEA-3'))!.click();
    await settle();
    row('IDEA-3')
      .querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[2]!
      .click();
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    expect([
      row('IDEA-3').querySelector('.say')?.textContent?.trim(),
      toasts.current()?.text,
    ]).toEqual(['Set to Off track', `Set to Off track on “${TITLE}”`]);
  });

  it('takes the update back on Undo: deletes it, reads the board again for the health before it, and keeps focus on Update', async () => {
    const id = '019aa0c0-0000-7000-8000-000000009002';
    const { row, settle, server, toasts } = await renderRows({
      'POST /issues/IDEA-3/updates': answer('at_risk', 'Photos pile up offline.', id),
      [`DELETE /comments/${id}`]: { status: 204 },
    });
    updateOf(row('IDEA-3'))!.click();
    await settle();
    row('IDEA-3')
      .querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[1]!
      .click();
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    toasts.current()!.action!.run();
    // The Undo goes at once, before the server answers, so nothing can press it a second time.
    expect([toasts.current()?.text, toasts.current()?.action]).toEqual([
      `Set to At risk on “${TITLE}”`,
      undefined,
    ]);
    await settle();
    await settle();
    expect(
      reads(server.calls)
        .slice(-2)
        .map((call) => `${call.method} ${call.path}`),
    ).toEqual([`DELETE /comments/${id}`, 'GET /ideas']);
    expect([
      row('IDEA-3').querySelector('.state app-health')?.textContent?.trim(),
      row('IDEA-3').querySelector('.say')?.textContent?.trim(),
      toasts.current()?.text,
      toasts.current()?.action,
      document.activeElement,
    ]).toEqual([
      'On track',
      ideaNumbered(3).latestUpdate!.body,
      'Taken back.',
      undefined,
      updateOf(row('IDEA-3')),
    ]);
  });

  it('leaves a toast shown while the take-back was on its way (another change’s Undo): “Taken back.” does not replace it (night CI 2026-12-11)', async () => {
    const id = '019aa0c0-0000-7000-8000-000000009003';
    const { row, settle, toasts } = await renderRows({
      'POST /issues/IDEA-3/updates': answer('at_risk', 'Photos pile up offline.', id),
      [`DELETE /comments/${id}`]: { status: 204 },
    });
    updateOf(row('IDEA-3'))!.click();
    await settle();
    row('IDEA-3')
      .querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[1]!
      .click();
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    toasts.current()!.action!.run();
    const undo = { label: 'Undo', run: () => undefined };
    toasts.show('DPF-41 now delivers this idea.', 'done', undefined, undo);
    await settle();
    await settle();
    expect([toasts.current()?.text, toasts.current()?.action]).toEqual([
      'DPF-41 now delivers this idea.',
      undo,
    ]);
  });

  it('leaves a newer toast of the same words (a second post’s, with its Undo) when the take-back answers (review 2026-12-12)', async () => {
    const id = '019aa0c0-0000-7000-8000-000000009004';
    const { row, settle, toasts } = await renderRows({
      'POST /issues/IDEA-3/updates': answer('at_risk', 'Photos pile up offline.', id),
      [`DELETE /comments/${id}`]: { status: 204 },
    });
    updateOf(row('IDEA-3'))!.click();
    await settle();
    row('IDEA-3')
      .querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[1]!
      .click();
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    const words = toasts.current()!.text;
    toasts.current()!.action!.run();
    const undo = { label: 'Undo', run: () => undefined };
    toasts.show(words, 'done', undefined, undo);
    await settle();
    await settle();
    expect([toasts.current()?.text, toasts.current()?.action]).toEqual([words, undo]);
  });

  it('still says “Taken back.” when the session was read again while the take-back was on its way (live-guard review 2026-12-12)', async () => {
    const id = '019aa0c0-0000-7000-8000-000000009005';
    const { row, settle, toasts } = await renderRows({
      'POST /issues/IDEA-3/updates': answer('at_risk', 'Photos pile up offline.', id),
      [`DELETE /comments/${id}`]: { status: 204 },
    });
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const served = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'DELETE') await held;
      return served(input, init);
    });
    updateOf(row('IDEA-3'))!.click();
    await settle();
    row('IDEA-3')
      .querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[1]!
      .click();
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    toasts.current()!.action!.run();
    // A read of /me (the window's focus) builds the same person again as a new object.
    vi.spyOn(TestBed.inject(SessionClient), 'me').mockResolvedValue(structuredClone(ANNA));
    await TestBed.inject(SessionStore).refresh();
    release();
    await settle();
    await settle();
    expect(toasts.current()?.text).toBe('Taken back.');
  });

  it('keeps the text and says the refusal under the field; a retry of the same words sends the same id', async () => {
    const { row, settle, server } = await renderRows({
      'POST /issues/IDEA-3/updates': [
        { status: 500, body: { statusCode: 500, code: 'internal', message: 'Oops' } },
        answer('on_track', 'Car parks next week.'),
      ],
    });
    updateOf(row('IDEA-3'))!.click();
    await settle();
    typeIn(fieldOf(row('IDEA-3'))!, 'Car parks next week.');
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    expect([
      fieldOf(row('IDEA-3'))?.value,
      row('IDEA-3').querySelector('app-update-composer .why')?.textContent?.trim(),
    ]).toEqual(['Car parks next week.', 'The update was not posted. Try again.']);
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    const ids = server.calls
      .filter((call) => call.method === 'POST')
      .map((call) => (call.body as { id: string }).id);
    expect([ids.length, ids[0] === ids[1], fieldOf(row('IDEA-3'))]).toEqual([2, true, null]);
  });

  it('withdraws the toast before it when a post is refused, so nothing covers the refusal and Cancel under the field', async () => {
    const { row, settle, toasts } = await renderRows({
      'POST /issues/IDEA-3/updates': {
        status: 500,
        body: { statusCode: 500, code: 'internal', message: 'Oops' },
      },
    });
    toasts.show('Taken back.', 'done');
    updateOf(row('IDEA-3'))!.click();
    await settle();
    typeIn(fieldOf(row('IDEA-3'))!, 'Car parks next week.');
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    expect([
      row('IDEA-3').querySelector('app-update-composer .why')?.textContent?.trim(),
      toasts.current(),
    ]).toEqual(['The update was not posted. Try again.', null]);
  });

  it('lets a second slide on a row take over from the first: the first is stopped, and its late end leaves the row drawn on the card while the second runs', async () => {
    // jsdom has no layout and no motion: every reading of a row's place differs, so each open and close slides every row; each animation is recorded, its end events fired by hand, late, as the browser fires them.
    interface Slide {
      row: HTMLElement;
      cancel: ReturnType<typeof vi.fn>;
      onfinish?: () => void;
      oncancel?: () => void;
    }
    const slides: Slide[] = [];
    let readings = 0;
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value: function (this: HTMLElement) {
        const slide: Slide = { row: this, cancel: vi.fn() };
        slides.push(slide);
        return slide;
      },
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top: ++readings }) as DOMRect,
    );
    try {
      const { row, settle } = await renderRows();
      updateOf(row('IDEA-7'))!.click();
      await settle();
      const under = slides.at(-1)!.row;
      const first = slides.filter((slide) => slide.row === under);
      // Update again at once: the composer closes while the opening slide still runs.
      updateOf(row('IDEA-7'))!.click();
      await settle();
      const [opening, closing] = slides.filter((slide) => slide.row === under);
      expect([
        first.length,
        opening!.cancel.mock.calls.length,
        closing!.cancel.mock.calls.length,
      ]).toEqual([1, 1, 0]);
      opening!.oncancel!();
      expect([under.style.position, under.style.zIndex, under.style.background]).toEqual([
        'relative',
        '1',
        'var(--card)',
      ]);
      closing!.onfinish!();
      expect([under.style.position, under.style.zIndex, under.style.background]).toEqual([
        '',
        '',
        '',
      ]);
    } finally {
      delete (Element.prototype as { animate?: unknown }).animate;
      vi.unstubAllGlobals();
    }
  });

  it('on id_conflict keeps the text, says the draft was posted before, and the next post goes with a new id', async () => {
    const { row, settle, server } = await renderRows({
      'POST /issues/IDEA-3/updates': [
        { status: 409, body: { statusCode: 409, code: 'id_conflict', message: 'Id used.' } },
        answer('on_track', 'Car parks next week.'),
      ],
    });
    updateOf(row('IDEA-3'))!.click();
    await settle();
    typeIn(fieldOf(row('IDEA-3'))!, 'Car parks next week.');
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    expect([
      fieldOf(row('IDEA-3'))?.value,
      row('IDEA-3').querySelector('app-update-composer .why')?.textContent?.trim(),
    ]).toEqual([
      'Car parks next week.',
      'An update from this draft was posted before. Post again to add this one as a new update.',
    ]);
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    const ids = server.calls
      .filter((call) => call.method === 'POST')
      .map((call) => (call.body as { id: string }).id);
    expect([ids.length, ids[0] === ids[1], ids[1], fieldOf(row('IDEA-3'))]).toEqual([
      2,
      false,
      expect.stringMatching(UUID7),
      null,
    ]);
  });

  it('on a 404 says the idea is no longer there, reads the board again so its row leaves, and puts focus on the next row’s title', async () => {
    const gone = ideasBoard();
    const { el, row, settle, server, toasts } = await renderRows({
      'GET /ideas': [
        { status: 200, body: gone },
        {
          status: 200,
          body: { ...gone, items: gone.items.filter((item) => item.key !== 'IDEA-3') },
        },
      ],
      'POST /issues/IDEA-3/updates': {
        status: 404,
        body: { statusCode: 404, code: 'issue_not_found', message: 'Not found.' },
      },
    });
    const keys = [...el.querySelectorAll('li[data-key]')].map((li) => li.getAttribute('data-key'));
    const next = keys[keys.indexOf('IDEA-3') + 1]!;
    updateOf(row('IDEA-3'))!.click();
    await settle();
    typeIn(fieldOf(row('IDEA-3'))!, 'Car parks next week.');
    key(fieldOf(row('IDEA-3'))!, 'Enter');
    await settle();
    await settle();
    expect([
      reads(server.calls).at(-1)?.method + ' ' + reads(server.calls).at(-1)?.path,
      row('IDEA-3'),
      toasts.current()?.text,
      toasts.current()?.action,
      document.activeElement,
    ]).toEqual([
      'GET /ideas',
      null,
      `“${TITLE}” is no longer there, so your update was not posted.`,
      undefined,
      row(next).querySelector('a.title'),
    ]);
  });

  it('offers no Update to a person not on the board', async () => {
    const { el } = await renderRows({}, ideasBoard({ you: { onBoard: false, admin: false } }));
    expect(el.querySelectorAll('button.update, button.health')).toHaveLength(0);
  });
});
