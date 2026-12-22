import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Status } from '@wilco/contracts';
import { MovePanel } from './move-panel';
import { ID_PREFIX } from './id-prefix';
import { status } from './testing';

async function render(target: Status) {
  const fixture = TestBed.createComponent(MovePanel);
  fixture.componentRef.setInput('status', target);
  const confirmed = vi.fn();
  const cancelled = vi.fn();
  fixture.componentInstance.confirmed.subscribe(confirmed);
  fixture.componentInstance.cancelled.subscribe(cancelled);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (name: string) => {
    [...el.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === name)
      ?.click();
    await fixture.whenStable();
  };
  const note = el.querySelector('textarea') as HTMLTextAreaElement;
  return {
    fixture,
    el,
    confirmed,
    cancelled,
    press,
    note,
    radios: () => [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')],
  };
}

describe('MovePanel', () => {
  it('asks for a resolution only when the status has one', async () => {
    expect((await render(status('In progress'))).radios()).toEqual([]);
    const closed = await render(status('Closed'));
    expect(closed.radios().map((radio) => radio.value)).toEqual([
      'Duplicate',
      "Won't do",
      'No repro',
    ]);
    expect(document.activeElement).toBe(closed.radios()[0]);
  });
  it('sends the move with the resolution and the note', async () => {
    const { el, confirmed, press, note, radios } = await render(status('Closed'));
    await press('Move');
    expect([confirmed.mock.calls.length, el.textContent]).toEqual([
      0,
      expect.stringContaining('Choose a resolution.'),
    ]);
    radios()[0]?.click();
    note.value = '  Same as FLT-450. ';
    note.dispatchEvent(new Event('input'));
    await press('Move');
    expect(confirmed).toHaveBeenCalledWith({ resolution: 'Duplicate', note: 'Same as FLT-450.' });
    const plain = await render(status('In progress'));
    await plain.press('Move');
    expect(plain.confirmed).toHaveBeenCalledWith({});
  });
  it('cancels without sending anything', async () => {
    const { fixture, confirmed, cancelled, press, note } = await render(status('Done'));
    await press('Cancel');
    note.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect([cancelled.mock.calls.length, confirmed.mock.calls.length]).toEqual([2, 0]);
  });

  it('names each resolution radio by its option', async () => {
    const { radios } = await render(status('Closed'));
    const name = (radio: HTMLInputElement) =>
      (radio.getAttribute('aria-labelledby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent?.trim())
        .join(' ');
    expect(radios().map(name)).toEqual(['Duplicate', "Won't do", 'No repro']);
  });
  it('labels the note Note (optional)', async () => {
    const { el, note } = await render(status('In progress'));
    const label = el.querySelector(`label[for="${note.id}"]`);
    expect(label?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Note (optional)');
  });
  it('says Choose a resolution. on the group and focuses its first radio', async () => {
    const { el, fixture, press, radios } = await render(status('Closed'));
    (document.activeElement as HTMLElement | null)?.blur();
    await press('Move');
    await fixture.whenStable();
    const group = el.querySelector('fieldset') as HTMLFieldSetElement;
    const said = document.getElementById(group.getAttribute('aria-describedby') ?? '');
    expect([
      said?.textContent?.trim(),
      group.getAttribute('aria-invalid'),
      document.activeElement,
      el.querySelector('[aria-live]'),
    ]).toEqual(['Choose a resolution.', 'true', radios()[0], null]);
    radios()[1]?.click();
    await fixture.whenStable();
    expect([group.getAttribute('aria-invalid'), el.textContent]).toEqual([
      null,
      expect.not.stringContaining('Choose a resolution.'),
    ]);
  });
  it('says the resolution is required before Move is pressed', async () => {
    const { radios } = await render(status('Closed'));
    expect(radios().map((radio) => radio.required)).toEqual(radios().map(() => true));
  });
  it('enters with the panel motion on a page card', async () => {
    const { el } = await render(status('In progress'));
    const section = el.querySelector('section');
    expect([
      section?.classList.contains('wl-enter'),
      section?.classList.contains('wl-card'),
    ]).toEqual([true, true]);
  });
});

// Solved-when-shipped design, "The request page and the Move panel": a move to Done on a request says when its customer hears.
describe('MovePanel, on a request', () => {
  const HELD =
    'Lena P. hears request 14 is solved when 1.1 ships, the release with its fix DSP-55 (target Thu 24 Dec). Until then the portal says “Fixed, on its way”.';
  async function renderHear(hear: unknown) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(MovePanel);
    fixture.componentRef.setInput('status', status('Done'));
    fixture.componentRef.setInput('hear', hear);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('says who hears and when above the note, with the setting’s link', async () => {
    const el = await renderHear({
      text: HELD,
      setting: { label: 'Dispatch’s setting', link: ['/projects', 'DSP', 'settings', 'service'] },
    });
    const say = el.querySelector('.hear')!;
    expect(say.textContent?.replace(/\s+/g, ' ').trim()).toBe(`${HELD} Dispatch’s setting`);
    expect(say.querySelector('app-icon')?.getAttribute('name')).toBe('mail');
    // The key never breaks at its hyphen.
    expect([...say.querySelectorAll('app-whole-keys .key')].map((key) => key.textContent)).toEqual([
      'DSP-55',
    ]);
    expect(say.querySelector('a')?.getAttribute('href')).toBe('/projects/DSP/settings/service');
    // Above the note, under the heading.
    const note = el.querySelector('app-form-field')!;
    expect(say.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(say.previousElementSibling?.tagName).toBe('H2');
    // Focus still goes to the note first, not the link.
    await new Promise((done) => setTimeout(done));
    expect(document.activeElement?.tagName).not.toBe('A');
  });

  it('says the sentence alone without a setting to point at, and nothing without one', async () => {
    const now = await renderHear({
      text: 'Lena P. gets an email now that request 14 is solved.',
      setting: null,
    });
    expect(now.querySelector('.hear')?.textContent?.trim()).toBe(
      'Lena P. gets an email now that request 14 is solved.',
    );
    expect(now.querySelector('.hear a')).toBeNull();
    TestBed.resetTestingModule();
    expect((await renderHear(null)).querySelector('.hear')).toBeNull();
  });
});

// Ideas plan task 4.5: an idea's Not doing and Shipped (ideas design, "Stages and their plain names").
describe('MovePanel, with a required note', () => {
  async function renderNote(required: boolean, label: string) {
    const fixture = TestBed.createComponent(MovePanel);
    fixture.componentRef.setInput('status', status('Done'));
    fixture.componentRef.setInput('noteRequired', required);
    fixture.componentRef.setInput('noteLabel', label);
    const confirmed = vi.fn();
    fixture.componentInstance.confirmed.subscribe(confirmed);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const move = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Move')!;
    const note = el.querySelector('textarea')!;
    return { fixture, el, confirmed, move, note };
  }
  const WHY = 'Why not? Everyone on the board reads this.';

  it('labels the note with the idea’s question, without "(optional)" while it is required', async () => {
    const { el, note } = await renderNote(true, WHY);
    expect(el.querySelector('label')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(WHY);
    expect(note.required).toBe(true);
    expect(note.getAttribute('placeholder')).toBeNull();
  });

  it('keeps Move unavailable while the note is blank, says "Write why first" once if it is tried, and moves once there is a note', async () => {
    const { fixture, el, confirmed, move, note } = await renderNote(true, WHY);
    expect(move.getAttribute('aria-disabled')).toBe('true');
    note.value = '   ';
    note.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    move.click();
    await fixture.whenStable();
    expect(confirmed).not.toHaveBeenCalled();
    expect(el.querySelector('.wl-error')?.textContent?.trim()).toBe('Write why first');
    expect(document.activeElement).toBe(note);
    move.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('.wl-error')).toHaveLength(1);
    note.value = 'Every customer we asked takes the digital note.';
    note.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(move.getAttribute('aria-disabled')).toBeNull();
    expect(el.querySelector('.wl-error')).toBeNull();
    move.click();
    expect(confirmed).toHaveBeenCalledWith({
      note: 'Every customer we asked takes the digital note.',
    });
  });

  // Ideas review 4: a note of nothing the API can store (U+0000 alone) is blank: Move refuses it, whatever the button shows.
  it('refuses a required note of U+0000 alone as blank', async () => {
    const { fixture, el, confirmed, move, note } = await renderNote(true, WHY);
    note.value = '\u0000';
    note.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    move.click();
    await fixture.whenStable();
    expect(confirmed).not.toHaveBeenCalled();
    expect(el.querySelector('.wl-error')?.textContent?.trim()).toBe('Write why first');
  });

  it('keeps an optional note optional under its own label (Shipped)', async () => {
    const { el, confirmed, move } = await renderNote(false, 'What changed for customers?');
    expect(el.querySelector('label')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'What changed for customers? (optional)',
    );
    move.click();
    expect(confirmed).toHaveBeenCalledWith({});
  });
});

// Issue preview plan, task 1b.3: the heading's id per instance, and the board's dialog keeps its own.
describe('MovePanel, ids', () => {
  it('labels itself by move-heading outside a preview, and by the frame’s prefixed id inside one', async () => {
    const plain = await render(status('Done'));
    expect([
      plain.el.querySelector('section')?.getAttribute('aria-labelledby'),
      plain.el.querySelector('h2')?.id,
    ]).toEqual(['move-heading', 'move-heading']);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: ID_PREFIX, useValue: signal('p2-') }],
    });
    const framed = await render(status('Done'));
    expect([
      framed.el.querySelector('section')?.getAttribute('aria-labelledby'),
      framed.el.querySelector('h2')?.id,
    ]).toEqual(['p2-move-heading', 'p2-move-heading']);
  });
});
