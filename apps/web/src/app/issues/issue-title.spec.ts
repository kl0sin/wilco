import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IssueTitle } from './issue-title';
import { ID_PREFIX } from './id-prefix';

const TITLE = 'Sign-in loop with single sign-on';

async function render(
  inputs: { canEdit?: boolean; editing?: boolean; draft?: string; level?: 1 | 2 } = {},
) {
  const fixture = TestBed.createComponent(IssueTitle);
  fixture.componentRef.setInput('title', TITLE);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const save = vi.fn();
  const close = vi.fn();
  const edit = vi.fn();
  fixture.componentInstance.save.subscribe(save);
  fixture.componentInstance.closeEditor.subscribe(close);
  fixture.componentInstance.edit.subscribe(edit);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, save, close, edit };
}

describe('IssueTitle', () => {
  it('is a button inside the h1 for a person who may edit, text otherwise', async () => {
    const editable = await render({ canEdit: true });
    const button = editable.el.querySelector('h1 > button');
    button?.dispatchEvent(new MouseEvent('click'));
    expect([button?.textContent?.trim(), editable.edit.mock.calls.length]).toEqual([TITLE, 1]);
    TestBed.resetTestingModule();
    const read = await render();
    expect([
      read.el.querySelector('h1 button'),
      read.el.querySelector('h1')?.textContent?.trim(),
    ]).toEqual([null, TITLE]);
  });

  it('opens the field with the title selected and the heading’s type', async () => {
    const { el, fixture } = await render({ canEdit: true, editing: true, draft: TITLE });
    fixture.componentInstance.focusField();
    const field = el.querySelector<HTMLTextAreaElement>('h1 textarea[aria-label="Title"]');
    expect([
      document.activeElement === field,
      field?.selectionStart,
      field?.selectionEnd,
      // The class that gives the field the heading's display type through the input atom's public --input-font (jsdom computes no custom property).
      field?.classList.contains('title-input'),
    ]).toEqual([true, 0, TITLE.length, true]);
  });

  describe('a click on the title (flow scan 2026-12-18: one click selected it all)', () => {
    afterEach(() => {
      delete (document as { caretPositionFromPoint?: unknown }).caretPositionFromPoint;
    });

    /** Clicks the title where the browser puts the caret at `offset` of its text, then opens the field as the page does. */
    async function clickAt(offset: number | null, detail = 1) {
      const rendered = await render({ canEdit: true });
      const text = rendered.el.querySelector('.title-text')!.firstChild!;
      (document as { caretPositionFromPoint?: unknown }).caretPositionFromPoint = () =>
        offset === null ? null : { offsetNode: text, offset };
      rendered.el
        .querySelector('h1 > button')!
        .dispatchEvent(new MouseEvent('click', { detail, clientX: 40, clientY: 10 }));
      rendered.fixture.componentRef.setInput('editing', true);
      rendered.fixture.componentRef.setInput('draft', TITLE);
      await rendered.fixture.whenStable();
      rendered.fixture.componentInstance.focusField();
      const field = rendered.el.querySelector<HTMLTextAreaElement>('textarea')!;
      return [document.activeElement === field, field.selectionStart, field.selectionEnd];
    }

    it('puts the caret where the title was clicked, selecting nothing', async () => {
      expect(await clickAt(8)).toEqual([true, 8, 8]);
    });

    it('puts the caret at the end when the click was beside the words', async () => {
      expect(await clickAt(null)).toEqual([true, TITLE.length, TITLE.length]);
    });

    it('selects the whole title when the keyboard opened it (Enter or Space on the title: no point was clicked)', async () => {
      expect(await clickAt(8, 0)).toEqual([true, 0, TITLE.length]);
    });
  });

  it('keeps the title one line: Enter adds no line break, and a pasted one becomes a space', async () => {
    const { el } = await render({ canEdit: true, editing: true, draft: TITLE });
    const field = el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    field.dispatchEvent(enter);
    field.value = 'Sign-in loop\nwith single\nsign-on';
    field.setSelectionRange(5, 5);
    field.dispatchEvent(new Event('input'));
    expect([enter.defaultPrevented, field.value, field.selectionStart]).toEqual([
      true,
      'Sign-in loop with single sign-on',
      5,
    ]);
  });

  it('paints the hover veil on the text inside the button, so each wrapped line gets its own', async () => {
    const { el } = await render({ canEdit: true });
    const text = el.querySelector('h1 > button > span');
    expect([text?.textContent?.trim(), text?.classList.contains('title-text')]).toEqual([
      TITLE,
      true,
    ]);
  });

  it('emits save with back for Enter and without for a blur, close for Escape', async () => {
    const { el, save, close } = await render({ canEdit: true, editing: true, draft: TITLE });
    const field = el.querySelector('textarea') as HTMLTextAreaElement;
    field.value = 'Typed';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    field.dispatchEvent(new FocusEvent('blur'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect([save.mock.calls, close.mock.calls]).toEqual([
      [[{ typed: 'Typed', back: true }], [{ typed: 'Typed', back: false }]],
      [[{ back: true }]],
    ]);
  });
});

// Issue preview plan, tasks 1b.3 and 1b.4: the heading's level and the ids per instance.
describe('IssueTitle, in a preview', () => {
  it('is an h1 by default and an h2 at level 2, the same button inside', async () => {
    const page = await render({ canEdit: true });
    const frame = await render({ canEdit: true, level: 2 });
    expect([
      page.el.querySelector('h1.title > button')?.textContent?.trim(),
      page.el.querySelector('h2'),
      frame.el.querySelector('h2.title > button')?.textContent?.trim(),
      frame.el.querySelector('h1'),
    ]).toEqual([TITLE, null, TITLE, null]);
  });

  it('puts the frame’s prefix before the button’s and the field’s ids', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ID_PREFIX, useValue: signal('p3-') }],
    });
    const shown = await render({ canEdit: true });
    expect(shown.el.querySelector('button')?.id).toBe('p3-title-button');
    shown.fixture.componentRef.setInput('editing', true);
    await shown.fixture.whenStable();
    expect(shown.el.querySelector('textarea')?.id).toBe('p3-title-input');
  });

  it('keeps the page’s ids as they are', async () => {
    const shown = await render({ canEdit: true });
    expect(shown.el.querySelector('button')?.id).toBe('title-button');
  });
});
