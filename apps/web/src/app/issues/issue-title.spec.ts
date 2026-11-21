import { TestBed } from '@angular/core/testing';
import { IssueTitle } from './issue-title';

const TITLE = 'Sign-in loop with single sign-on';

async function render(inputs: { canEdit?: boolean; editing?: boolean; draft?: string } = {}) {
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
