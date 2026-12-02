import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Editor } from '@tiptap/core';
import { DescriptionEditor } from './description-editor';
import { DESCRIPTION_EDITOR, DescriptionField } from './description-field';

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const HINT = 'One line on what it brings';
const DRAFT = '### New\n\n- Print the handover sheet from the tablet (DSP-230)\n';

@Component({
  imports: [DescriptionField],
  template: `<app-description-field [(value)]="value" [leadLine]="lead()" />`,
})
class Host {
  readonly value = signal('');
  readonly lead = signal<string | null>(HINT);
  readonly field = viewChild.required(DescriptionField);
}

async function render(markdown: string, lead: string | null = HINT) {
  TestBed.configureTestingModule({
    providers: [
      { provide: DESCRIPTION_EDITOR, useValue: () => Promise.resolve(DescriptionEditor) },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.value.set(markdown);
  fixture.componentInstance.lead.set(lead);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => expect(el.querySelector('.ProseMirror')).not.toBeNull());
  await fixture.whenStable();
  const editor = (el.querySelector('.ProseMirror') as HTMLElement & { editor: Editor }).editor;
  return { el, host: fixture.componentInstance, editor, fixture };
}

describe('the description editor’s lead line (a release’s description)', () => {
  afterEach(() => document.querySelectorAll('[ng-version]').forEach((n) => n.remove()));

  it('puts an empty first line above the loaded draft, hinted, and the caret in it; untouched, nothing is an edit', async () => {
    const { el, host, editor } = await render(DRAFT);
    const first = el.querySelector('.ProseMirror > :first-child') as HTMLElement;
    expect([first.tagName, first.textContent, first.dataset['placeholder']]).toEqual([
      'P',
      '',
      HINT,
    ]);
    expect(el.querySelector('app-description-editor')?.classList).toContain('wl-lead');
    host.field().focus();
    expect(editor.state.selection.from).toBe(1);
    host.field().flush();
    expect(host.value()).toBe(DRAFT);
    // Nothing to undo: the line came with the loading.
    expect(editor.can().undo()).toBe(false);
  });

  it('saves the line typed into it above the draft', async () => {
    const { host, editor } = await render(DRAFT);
    host.field().focus();
    editor.view.dispatch(editor.state.tr.insertText('Depot tablets print.', 1));
    host.field().flush();
    expect(host.value()).toBe(`Depot tablets print.\n\n${DRAFT}`);
  });

  it('keeps one hinted line on an empty description', async () => {
    const { el, editor } = await render('');
    expect(editor.state.doc.childCount).toBe(1);
    expect((el.querySelector('.ProseMirror > p') as HTMLElement).dataset['placeholder']).toBe(HINT);
  });

  it('changes nothing on an issue’s description', async () => {
    const { el } = await render(DRAFT, null);
    expect(el.querySelector('.ProseMirror > :first-child')?.tagName).toBe('H3');
    expect(el.querySelector('app-description-editor')?.classList).not.toContain('wl-lead');
  });
});
