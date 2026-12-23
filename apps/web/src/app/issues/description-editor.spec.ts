import { Component, signal, viewChild, type Provider } from '@angular/core';
import { CdkConnectedOverlay } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { Editor } from '@tiptap/core';
import type { Attachment, PersonRef } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { DescriptionEditor } from './description-editor';
import { DESCRIPTION_EDITOR, DescriptionField } from './description-field';
import { IssueStore } from './issue.store';
import { FLEET, PEOPLE, fleetIssue } from './testing';
import { fakeClock } from '../ui/atoms/testing';
import { FileStrip } from '../attachments/file-strip';
import { ToastService } from '../toasts/toast.service';

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

@Component({
  imports: [DescriptionField],
  template: `<app-description-field
    [(value)]="value"
    [readOnly]="readOnly()"
    [locked]="locked()"
    [slim]="slim()"
    (commit)="commits = commits + 1"
    (escaped)="escapes = escapes + 1"
  />`,
})
class Host {
  readonly value = signal('');
  readonly readOnly = signal(false);
  readonly locked = signal(false);
  readonly slim = signal(false);
  readonly field = viewChild.required(DescriptionField);
  commits = 0;
  escapes = 0;
}

/** The chunk loaded with the spec: imported inside a test, it took longer than a test waits on a busy machine. */
const realEditor = () => Promise.resolve(DescriptionEditor);

async function render(
  markdown: string,
  load: () => Promise<unknown> = realEditor,
  providers: Provider[] = [],
) {
  let loading: Promise<unknown> = Promise.resolve();
  TestBed.configureTestingModule({
    providers: [{ provide: DESCRIPTION_EDITOR, useValue: () => (loading = load()) }, ...providers],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.value.set(markdown);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  /** The editor once its chunk has arrived and the field has drawn it: waits for the load, not for a time. */
  const ready = async () => {
    await loading;
    await fixture.whenStable();
    expect(el.querySelector('.ProseMirror')).not.toBeNull();
    return (el.querySelector('.ProseMirror') as HTMLElement & { editor: Editor }).editor;
  };
  const tool = (name: string) =>
    el.querySelector<HTMLButtonElement>(`[role="toolbar"] button[aria-label="${name}"]`);
  const key = (target: Element, init: KeyboardEventInit) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
    );
  return { fixture, el, host: fixture.componentInstance, ready, tool, key };
}

/** Types at the end of the textblock whose text is `where`, as a person would. */
function typeAfter(editor: Editor, where: string, text: string) {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent === where) at = pos + node.nodeSize - 1;
    return at < 0;
  });
  editor.view.dispatch(editor.state.tr.insertText(text, at));
}

/** Types as a keyboard does, one character at a time, so the Markdown shortcuts (input rules) see each one. */
function typeText(editor: Editor, text: string) {
  for (const char of text) {
    const { view } = editor;
    const { from, to } = view.state.selection;
    const handled = view.someProp('handleTextInput', (input) =>
      input(view, from, to, char, () => view.state.tr.insertText(char, from, to)),
    );
    if (!handled) view.dispatch(view.state.tr.insertText(char, from, to));
  }
}

describe('the description editor', () => {
  afterEach(() =>
    document.querySelectorAll('[ng-version], app-description-field').forEach((n) => n.remove()),
  );

  it('shows the plain text area while its chunk loads, then the editor with what was typed and the focus', async () => {
    let arrive = () => undefined as void;
    const later = new Promise<void>((resolve) => (arrive = resolve));
    const { el, host, ready } = await render('', () => later.then(realEditor));
    const plain = el.querySelector('textarea') as HTMLTextAreaElement;
    expect([
      plain.getAttribute('aria-label'),
      el.querySelector('.room')?.getAttribute('aria-hidden'),
    ]).toEqual(['Description', 'true']);
    plain.value = 'Typed **early**';
    plain.dispatchEvent(new Event('input'));
    plain.focus();
    arrive();
    const editor = await ready();
    // In the swap's own task, not on Tiptap's next frame: a key typed in between would fall to the page.
    expect(document.activeElement).toBe(editor.view.dom);
    expect([
      el.querySelector('textarea'),
      el.querySelector('.ProseMirror strong')?.textContent,
      host.value(),
    ]).toEqual([null, 'early', 'Typed **early**']);
  });

  it('keeps a space typed last in the plain text area when the editor takes over, so the next word does not run into it', async () => {
    let arrive = () => undefined as void;
    const later = new Promise<void>((resolve) => (arrive = resolve));
    const { el, host, ready, fixture } = await render('', () => later.then(realEditor));
    const plain = el.querySelector('textarea') as HTMLTextAreaElement;
    plain.value = 'we need the ';
    plain.dispatchEvent(new Event('input'));
    plain.focus();
    arrive();
    const editor = await ready();
    // The text area stays while the text ends in the space, and gives way at the next key.
    expect(document.activeElement).toBe(plain);
    plain.value = 'we need the d';
    plain.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect([el.querySelector('textarea'), document.activeElement]).toEqual([null, editor.view.dom]);
    typeText(editor, 'epot');
    host.field().flush();
    expect(host.value()).toBe('we need the depot');
  });

  it('keeps the plain text area and says so quietly when the chunk cannot load', async () => {
    const { el, fixture } = await render('Kept', () => Promise.reject(new Error('offline')));
    await vi.waitFor(() => expect(el.querySelector('.failed')).not.toBeNull());
    await fixture.whenStable();
    expect([
      (el.querySelector('textarea') as HTMLTextAreaElement).value,
      el.querySelector('.failed')?.textContent?.trim(),
    ]).toEqual(['Kept', 'The formatting tools did not load: Markdown works here as it is.']);
  });

  it('writes back every untouched line as it came after an edit in a list item and a table cell', async () => {
    const source = '* one\n* two\n\n| Device  | Kept |\n|---------|------|\n| Pixel 7 | no   |\n';
    const { host, ready } = await render(source);
    const editor = await ready();
    // The text is written back once typing has rested (150 ms): the test's clock runs that rest, so a busy machine cannot outlast a wait.
    vi.useFakeTimers();
    typeAfter(editor, 'two', ' (2)');
    typeAfter(editor, 'no', 'pe');
    expect(host.value()).toBe(source);
    vi.runOnlyPendingTimers();
    expect(host.value()).toBe(
      '* one\n* two (2)\n\n| Device  | Kept |\n|---------|------|\n| Pixel 7 | nope   |\n',
    );
  });

  describe('a mention in the stored form', () => {
    const ANNA = '019aa0c0-0000-7000-8000-00000000a001';
    const anna = `[@Anna K.](mention:user/${ANNA})`;
    /** The position right after the mention in the first textblock. */
    const afterMention = (editor: Editor) => {
      let at = -1;
      editor.state.doc.descendants((node, pos) => {
        if (at < 0 && node.type.name === 'mention') at = pos + node.nodeSize;
        return at < 0;
      });
      return at;
    };

    it('opens as one atom drawn "@" and the label, with no link, no pill and no id in the page', async () => {
      const { el, ready } = await render(`Ask ${anna} about the depot printer.\n`);
      const editor = await ready();
      const mention = el.querySelector('.ProseMirror .wl-mention') as HTMLElement;
      expect([
        mention.textContent,
        mention.tagName,
        el.querySelector('.ProseMirror a'),
        el.querySelector('.wl-kept'),
        el.querySelector('.ProseMirror')?.innerHTML.includes(ANNA),
        editor.state.doc.firstChild?.child(1).type.name,
        editor.state.doc.firstChild?.child(1).nodeSize,
      ]).toEqual(['@Anna K.', 'SPAN', null, null, false, 'mention', 1]);
    });

    it('keeps its bytes when the paragraph around it is edited, before and after it', async () => {
      const source = `Ask ${anna} about it.\n`;
      const { host, ready, fixture } = await render(source);
      const editor = await ready();
      const tick = fakeClock(fixture);
      const at = afterMention(editor);
      editor.view.dispatch(editor.state.tr.insertText(' and Piotr', at));
      editor.view.dispatch(editor.state.tr.insertText('please ', 'Ask '.length + 1));
      await tick(200);
      expect(host.value()).toBe(`Ask please ${anna} and Piotr about it.\n`);
    });

    it('moves the caret over it as over one character, and Backspace after it takes it whole', async () => {
      const { host, ready, fixture, key } = await render(`Ask ${anna} now\n`);
      const editor = await ready();
      const tick = fakeClock(fixture);
      const at = afterMention(editor);
      editor.commands.setTextSelection(at);
      expect(editor.state.doc.textBetween(at - 1, at, '', '#')).toBe('#'); // one position, the atom
      key(editor.view.dom, { key: 'Backspace' });
      await tick(200);
      expect(host.value()).toBe('Ask  now\n');
      expect(editor.state.doc.textContent).toBe('Ask  now');
      expect(host.value()).not.toContain('mention:');
    });

    it('takes Bold over a sentence with a mention in one run, and opens it again drawn, not kept', async () => {
      const { el, host, ready, fixture } = await render(`Ready ${anna} now\n`);
      const editor = await ready();
      const tick = fakeClock(fixture);
      editor.commands.selectAll();
      editor.commands.toggleBold();
      await tick(200);
      // Opened again it is drawn, not kept: "M11 a mention in bold text" of the corpus.
      expect([
        host.value(),
        el.querySelector('.ProseMirror strong .wl-mention')?.textContent,
        editor.view.dom.innerHTML.includes(ANNA),
      ]).toEqual([`**Ready ${anna} now**\n`, '@Anna K.', false]);
    });

    it('leaves a mention out of a code mark put over it: never code, so never its id as text', async () => {
      const { host, ready, fixture } = await render(`Ready ${anna} now\n`);
      const editor = await ready();
      const tick = fakeClock(fixture);
      editor.commands.selectAll();
      editor.commands.toggleCode();
      await tick(200);
      expect(host.value()).toBe(`\`Ready\` ${anna} \`now\`\n`);
    });

    it('writes a "!" right before a mention escaped, so it never becomes an image', async () => {
      const { ready } = await render('\n');
      const editor = await ready();
      const mention = { type: 'mention', attrs: { id: ANNA, label: 'Anna K.' } };
      expect(
        editor.markdown!.serialize({
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Wow!' }, mention] }],
        }),
      ).toBe(`Wow\\!${anna}`);
    });

    it('carries the person through a cut and paste in the editor, with no id in the page', async () => {
      const { host, ready, fixture } = await render(`Ask ${anna} now\n\nThen\n`);
      const editor = await ready();
      const tick = fakeClock(fixture);
      const first = editor.state.doc.firstChild!;
      editor.commands.setTextSelection({ from: 1, to: first.nodeSize - 1 });
      const { dom, text } = editor.view.serializeForClipboard(editor.state.selection.content());
      editor.commands.deleteRange({ from: 1, to: first.nodeSize - 1 });
      await tick(200);
      expect(host.value()).not.toContain(ANNA);
      editor.commands.setTextSelection(1);
      // jsdom has no ClipboardEvent; the paste goes through the editor's own paste handling all the same.
      globalThis.ClipboardEvent ??= class extends Event {
        readonly clipboardData = null;
      } as unknown as typeof ClipboardEvent;
      editor.view.pasteHTML(dom.innerHTML);
      await tick(200);
      expect([text, host.value(), editor.view.dom.innerHTML.includes(ANNA)]).toEqual([
        'Ask @Anna K. now',
        `Ask ${anna} now\n\nThen\n`,
        false,
      ]);
    });
  });

  describe('the @ picker', () => {
    const OLEK: PersonRef = {
      id: '019aa0c0-0000-7000-8000-000000000006',
      name: 'Olek B.',
      image: null,
    };
    const MAJA: PersonRef = {
      id: '019aa0c0-0000-7000-8000-000000000005',
      name: 'Maja W.',
      image: null,
    };
    const readers = [PEOPLE.anna, PEOPLE.piotr, PEOPLE.jan, PEOPLE.tom, MAJA];
    /** The issue's store as the page holds it: Dispatch's readers, Tom assigned, Anna reported it, Jan wrote on it. */
    function store(people: readonly PersonRef[] = readers): Provider {
      return {
        provide: IssueStore,
        useValue: {
          people: signal(people),
          project: signal({ ...FLEET, name: 'Dispatch' }),
          issue: signal(fleetIssue({ assignee: PEOPLE.tom, reporter: PEOPLE.anna })),
          activity: signal([{ type: 'comment', author: PEOPLE.jan }]),
        },
      };
    }
    let server: ReturnType<typeof fakeServer>;
    beforeEach(() => {
      server = fakeServer({
        'GET /users': {
          status: 200,
          body: [...readers, OLEK].map((each) => ({
            ...each,
            avatar: null,
            organisationRole: 'Member',
            disabledAt: null,
          })),
        },
      });
      vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    });
    const picker = () => document.querySelector<HTMLElement>('app-mention-picker');
    const rows = () =>
      [...(picker()?.querySelectorAll('[role="option"]') ?? [])].map(
        (row) =>
          `${row.getAttribute('aria-selected') === 'true' ? '>' : ''}${row.textContent!.trim()}`,
      );
    const quiet = () =>
      [...(picker()?.querySelectorAll('.quiet') ?? [])].map((line) => line.textContent!.trim());

    /** The text "Ask " with the caret after it (Markdown keeps no space at a block's end, so it is typed). */
    async function typing(markdown = 'Ask\n', providers: Provider[] = [store()]) {
      const rendered = await render(markdown, realEditor, providers);
      const editor = await rendered.ready();
      editor.commands.focus('end');
      editor.view.focus();
      if (markdown === 'Ask\n') typeText(editor, ' ');
      const type = async (text: string) => {
        typeText(editor, text);
        await rendered.fixture.whenStable();
      };
      return { ...rendered, editor, type };
    }

    it('opens under the caret on @ with the readers, the assignee and the writers first, then by name, and reads the organisation once', async () => {
      const { editor, type, fixture } = await typing();
      await type('@');
      expect(rows()).toEqual(['>Tom R.', 'Anna K.', 'Jan S.', 'Maja W.', 'Piotr']);
      expect(picker()?.querySelector('.head')?.textContent?.trim()).toBe(
        'People who can read Dispatch',
      );
      const first = picker()!.querySelector('[role="option"]')!;
      expect(editor.view.dom.getAttribute('aria-activedescendant')).toBe(first.id);
      expect(document.activeElement).toBe(editor.view.dom);
      await type('a');
      expect(rows()).toEqual(['>Anna K.']);
      await type(' ');
      await type('@p');
      await fixture.whenStable();
      expect(rows()).toEqual(['>Piotr']);
      expect(server.calls.map((call) => call.path)).toEqual(['/users']);
    });

    it('places the panel again when the typed letters change what it lists', async () => {
      const { type, fixture } = await typing();
      await type('@');
      const panel = fixture.debugElement
        .queryAllNodes(By.directive(CdkConnectedOverlay))
        .map((node) => node.injector.get(CdkConnectedOverlay))
        .find((overlay) => overlay.open)!;
      const placed = vi.spyOn(panel.overlayRef, 'updatePosition');
      await type('a');
      await fixture.whenStable();
      expect(rows()).toEqual(['>Anna K.']);
      expect(placed).toHaveBeenCalled();
    });

    it('follows the typed @ when the text moves under it (the composer’s glide, a scroll inside the pane), placing the panel only when it moved', async () => {
      const { editor, fixture } = await typing();
      const tick = fakeClock(fixture);
      typeText(editor, '@');
      await tick(0);
      const panel = fixture.debugElement
        .queryAllNodes(By.directive(CdkConnectedOverlay))
        .map((node) => node.injector.get(CdkConnectedOverlay))
        .find((overlay) => overlay.open)!;
      const placed = vi.spyOn(panel.overlayRef, 'updatePosition');
      let top = 100;
      vi.spyOn(
        editor.view.dom.querySelector('.suggestion')!,
        'getBoundingClientRect',
      ).mockImplementation(() => new DOMRect(40, top, 12, 18));
      // Opened mid-glide: the next frame finds the text moved on, and the panel goes with it.
      await tick(16);
      placed.mockClear();
      top = 106;
      await tick(16);
      expect(placed).toHaveBeenCalledTimes(1);
      // At rest it is looked at no more, and placed no more.
      await tick(100);
      top = 112;
      await tick(100);
      expect(placed).toHaveBeenCalledTimes(1);
      // A scroll inside the pane, which the overlay does not hear: the panel follows in the next frame.
      editor.view.dom.dispatchEvent(new Event('scroll'));
      await tick(16);
      expect(placed).toHaveBeenCalledTimes(2);
      await tick(100);
      expect(placed).toHaveBeenCalledTimes(2);
      // A transition starting anywhere on the page (the composer's glide) is looked at too, and one still frame is not yet rest: a glide may start a frame late.
      top = 120;
      document.body.dispatchEvent(new Event('transitionrun'));
      await tick(16);
      expect(placed).toHaveBeenCalledTimes(3);
      await tick(16);
      top = 126;
      await tick(16);
      expect(placed).toHaveBeenCalledTimes(4);
      // 16 px from the window's edges; the bottom and end ones as 0, which the overlay counts twice.
      expect(panel.viewportMargin).toEqual({ top: 16, start: 16, bottom: 0, end: 0 });
    });

    it('brings a typed line the glide carried out of the window back into it once the text rests, and never after a scroll', async () => {
      // Focused and placed without the focus command, whose own scroll comes a real frame later.
      const { ready, fixture } = await render('Ask\n', realEditor, [store()]);
      const editor = await ready();
      editor.view.focus();
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      const tick = fakeClock(fixture);
      typeText(editor, ' @');
      await tick(0);
      vi.spyOn(
        editor.view.dom.querySelector('.suggestion')!,
        'getBoundingClientRect',
      ).mockImplementation(() => new DOMRect(40, innerHeight + 20, 12, 18));
      const dispatch = vi.spyOn(editor.view, 'dispatch');
      const brought = () => dispatch.mock.calls.filter(([tr]) => tr.scrolledIntoView).length;
      // The text's own scroll as the @ was typed, heard a frame after the opening.
      document.dispatchEvent(new Event('scroll'));
      await tick(100);
      expect(brought()).toBe(1);
      await tick(100);
      expect(brought()).toBe(1);
      // The person scrolled the line away, and something on the page moves: it stays where they put it.
      document.dispatchEvent(new Event('scroll'));
      await tick(100);
      document.body.dispatchEvent(new Event('transitionrun'));
      await tick(100);
      expect(brought()).toBe(1);
    });

    it('opens nothing for a text that ends in @ while it has no caret (a draft loaded again with the page), and one panel once it is typed in', async () => {
      const { ready, fixture } = await render('Note for @\n', realEditor, [store()]);
      const editor = await ready();
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      await fixture.whenStable();
      expect([picker(), document.activeElement]).toEqual([null, document.body]);
      editor.view.focus();
      typeText(editor, 'a');
      await fixture.whenStable();
      expect([document.querySelectorAll('app-mention-picker').length, rows()]).toEqual([
        1,
        ['>Anna K.'],
      ]);
    });

    it('names the people who match and cannot read the project, offers nobody, and closes at a space after a name that matches nobody', async () => {
      const { type, editor } = await typing();
      await type('@ol');
      await vi.waitFor(() =>
        expect(quiet()).toContain('Olek B. cannot open Dispatch and is not offered.'),
      );
      expect([rows(), quiet()]).toEqual([
        [],
        [
          'Nobody by that name can read Dispatch.',
          'Olek B. cannot open Dispatch and is not offered.',
        ],
      ]);
      expect(editor.view.dom.hasAttribute('aria-activedescendant')).toBe(false);
      await type(' ');
      expect(picker()).toBeNull();
      expect(editor.state.doc.textContent).toBe('Ask @ol ');
    });

    it('moves with ↑ ↓ and inserts the chosen person as one mention with Enter or Tab, the name as its label', async () => {
      const { key, editor, host, fixture } = await typing();
      const tick = fakeClock(fixture);
      typeText(editor, '@');
      await tick(0);
      key(editor.view.dom, { key: 'ArrowDown' });
      key(editor.view.dom, { key: 'ArrowDown' });
      key(editor.view.dom, { key: 'ArrowUp' });
      await tick(0);
      expect(rows()[1]).toBe('>Anna K.');
      key(editor.view.dom, { key: 'Enter' });
      await tick(200);
      expect(picker()).toBeNull();
      expect(host.value()).toBe(`Ask [@Anna K.](mention:user/${PEOPLE.anna.id})\n`);
      typeText(editor, 'and @pio');
      await tick(0);
      key(editor.view.dom, { key: 'Tab' });
      await tick(200);
      expect(host.value()).toBe(
        `Ask [@Anna K.](mention:user/${PEOPLE.anna.id}) and [@Piotr](mention:user/${PEOPLE.piotr.id})\n`,
      );
      expect([host.commits, host.escapes, document.activeElement]).toEqual([0, 0, editor.view.dom]);
    });

    it('closes on Escape only: the typed text kept, the field open and its Escape not sent', async () => {
      const { type, key, editor, host } = await typing();
      await type('@ol');
      expect(picker()).not.toBeNull();
      key(editor.view.dom, { key: 'Escape' });
      await vi.waitFor(() => expect(picker()).toBeNull());
      expect([editor.state.doc.textContent, host.escapes, document.activeElement]).toEqual([
        'Ask @ol',
        0,
        editor.view.dom,
      ]);
      expect(editor.view.dom.hasAttribute('aria-activedescendant')).toBe(false);
      key(editor.view.dom, { key: 'Escape' });
      expect(host.escapes).toBe(1);
    });

    it('stops ↑ ↓ at the list’s ends, starts again at the first row for a new query, and leaves the chords to the text', async () => {
      const { key, editor, host, fixture } = await typing();
      const tick = fakeClock(fixture);
      typeText(editor, '@');
      await tick(0);
      key(editor.view.dom, { key: 'ArrowUp' });
      await tick(0);
      expect(rows()[0]).toBe('>Tom R.');
      for (let press = 0; press < 7; press++) key(editor.view.dom, { key: 'ArrowDown' });
      await tick(0);
      expect(rows()[4]).toBe('>Piotr');
      key(editor.view.dom, { key: 'ArrowUp' });
      key(editor.view.dom, { key: 'ArrowUp' });
      await tick(0);
      expect(rows()[2]).toBe('>Jan S.');
      // A narrower query: the choice is its first row again.
      typeText(editor, 'a');
      await tick(0);
      expect(rows()).toEqual(['>Anna K.']);
      // Ctrl/⌘+Enter with a row offered is the text's commit: nobody is put in.
      key(editor.view.dom, { key: 'Enter', ctrlKey: true });
      key(editor.view.dom, { key: 'Enter', metaKey: true });
      key(editor.view.dom, { key: 'ArrowDown', altKey: true });
      await tick(200);
      expect([host.commits, editor.state.doc.textContent, host.value()]).toEqual([
        1,
        'Ask @a',
        'Ask @a\n',
      ]);
    });

    it('closes when the text loses focus', async () => {
      const { type } = await typing();
      await type('@');
      expect(picker()).not.toBeNull();
      const elsewhere = document.body.appendChild(document.createElement('button'));
      elsewhere.focus();
      await vi.waitFor(() => expect(picker()).toBeNull());
      elsewhere.remove();
    });

    it('keeps the caret in the text at a press on its heading or a quiet line, and stays open', async () => {
      const { type, editor } = await typing();
      await type('@ol');
      await vi.waitFor(() => expect(quiet().length).toBe(2));
      for (const line of [
        picker()!.querySelector('.head')!,
        ...picker()!.querySelectorAll('.quiet'),
      ]) {
        const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        line.dispatchEvent(press);
        expect([press.defaultPrevented, document.activeElement]).toEqual([true, editor.view.dom]);
      }
      expect(picker()).not.toBeNull();
    });

    it('leaves @ as text in code, and where no issue holds the field (the New issue dialog)', async () => {
      // After a space inside a code span, where @ would open the picker in plain text.
      const inSpan = await typing('see `co de`\n');
      inSpan.editor.commands.setTextSelection('see co '.length + 1);
      await inSpan.type('@a');
      expect([picker(), inSpan.editor.getHTML()]).toEqual([
        null,
        '<p>see <code>co @ade</code></p>',
      ]);
      inSpan.fixture.destroy();
      TestBed.resetTestingModule();
      const inBlock = await typing('```\nx\n```\n');
      await inBlock.type(' @a');
      expect([picker(), inBlock.editor.getHTML()]).toEqual([null, '<pre><code>x @a</code></pre>']);
      inBlock.fixture.destroy();
      TestBed.resetTestingModule();
      const noIssue = await typing('Ask\n', []);
      await noIssue.type('@a');
      expect([picker(), server.calls]).toEqual([null, []]);
    });

    it('opens no picker while the issue’s readers are not known (their read failed), so no reader is ever named as one who cannot open it', async () => {
      const { type } = await typing('Ask\n', [store([])]);
      await type('@an');
      expect([picker(), server.calls]).toEqual([null, []]);
    });
  });

  it('opens what it cannot draw as a named "Kept as Markdown" block, and names each task box', async () => {
    const { el, ready } = await render(
      '<details>\n<summary>Log</summary>\n</details>\n\n- [ ] write the fix\n',
    );
    await ready();
    expect([
      el.querySelector('.wl-kept')?.getAttribute('aria-label'),
      el.querySelector('.wl-kept')?.textContent,
      el.querySelector('input[type="checkbox"]')?.getAttribute('aria-label'),
      el.querySelector('.ProseMirror')?.getAttribute('role'),
      el.querySelector('.ProseMirror')?.getAttribute('aria-label'),
      el.querySelector('.ProseMirror')?.getAttribute('aria-multiline'),
    ]).toEqual([
      'Kept as Markdown',
      '<details>\n<summary>Log</summary>\n</details>',
      'Not done: write the fix',
      'textbox',
      'Description',
      'true',
    ]);
  });

  it('has the design’s toolbar: one tab stop that arrows, Home and End move, pressed states and platform shortcuts', async () => {
    const { el, ready, tool, key, fixture } = await render('**bold** text');
    const editor = await ready();
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')];
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Bold',
      'Italic',
      'Strikethrough',
      'Code',
      'Link',
      'Heading',
      'Subheading',
      'Bulleted list',
      'Numbered list',
      'Task list',
      'Quote',
      'Code block',
      'Undo',
      'Redo',
      'Markdown source',
    ]);
    expect(buttons.filter((button) => button.tabIndex === 0).map((b) => b.ariaLabel)).toEqual([
      'Bold',
    ]);
    expect(tool('Bold')?.getAttribute('aria-keyshortcuts')).toMatch(/^(Meta|Control)\+B$/);
    editor.commands.setTextSelection(3);
    await fixture.whenStable();
    expect([
      tool('Bold')?.getAttribute('aria-pressed'),
      tool('Italic')?.getAttribute('aria-pressed'),
    ]).toEqual(['true', 'false']);
    expect([tool('Undo')?.disabled, tool('Redo')?.disabled]).toEqual([true, true]);
    tool('Bold')?.focus();
    key(tool('Bold')!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tool('Italic'));
    key(tool('Italic')!, { key: 'End' });
    expect(document.activeElement).toBe(tool('Markdown source'));
    key(tool('Markdown source')!, { key: 'Home' });
    await fixture.whenStable();
    expect([document.activeElement === tool('Bold'), tool('Bold')?.tabIndex]).toEqual([true, 0]);
  });

  it('draws the portal’s few tools where slim, with its one tab stop among them (Customer Service, item 11)', async () => {
    const { el, host, ready, tool, key } = await render('text');
    host.slim.set(true);
    await ready();
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')];
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Bold',
      'Italic',
      'Link',
      'Bulleted list',
      'Numbered list',
    ]);
    expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([tool('Bold')]);
    tool('Bold')?.focus();
    key(tool('Bold')!, { key: 'End' });
    expect(document.activeElement).toBe(tool('Numbered list'));
  });

  it('offers no block action while the caret is in a table cell, which holds one line of Markdown (STRUCTURE-4)', async () => {
    const { ready, tool, fixture } = await render('|Col|Other|\n|-|-|\n|cell c|d|\n');
    const editor = await ready();
    let at = -1;
    editor.state.doc.descendants((node, pos) => {
      if (at < 0 && node.isTextblock && node.textContent === 'cell c') at = pos + 2;
    });
    editor.commands.setTextSelection(at);
    await fixture.whenStable();
    const names = [
      'Heading',
      'Subheading',
      'Bulleted list',
      'Numbered list',
      'Task list',
      'Quote',
      'Code block',
    ];
    expect([names.map((name) => tool(name)?.disabled), tool('Bold')?.disabled]).toEqual([
      names.map(() => true),
      false,
    ]);
  });

  it('formats from the toolbar and with the Markdown shortcuts while typing, and undoes and redoes', async () => {
    const { host, ready, tool, fixture } = await render('');
    const editor = await ready();
    const enter = () =>
      editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    typeText(editor, 'Steps');
    tool('Heading')?.click();
    editor.commands.setTextSelection(editor.state.doc.content.size);
    enter();
    typeText(editor, '[ ] write it');
    enter();
    enter(); // Enter on an empty item leaves the list
    typeText(editor, 'Some **bold** words');
    editor.commands.blur();
    await vi.waitFor(() =>
      expect(host.value()).toBe('## Steps\n\n- [ ] write it\n\nSome **bold** words'),
    );
    await fixture.whenStable();
    expect(tool('Undo')?.disabled).toBe(false);
    tool('Undo')?.click();
    editor.commands.blur();
    await vi.waitFor(() =>
      expect(host.value()).not.toBe('## Steps\n\n- [ ] write it\n\nSome **bold** words'),
    );
    tool('Redo')?.click();
    editor.commands.blur();
    await vi.waitFor(() =>
      expect(host.value()).toBe('## Steps\n\n- [ ] write it\n\nSome **bold** words'),
    );
  });

  it('sends Ctrl/⌘+Enter with the latest Markdown already written, and Escape', async () => {
    const { host, ready, key } = await render('Text.\n');
    const editor = await ready();
    typeAfter(editor, 'Text.', ' More.');
    key(editor.view.dom, { key: 'Enter', ctrlKey: true });
    expect([host.commits, host.value()]).toEqual([1, 'Text. More.\n']);
    key(editor.view.dom, { key: 'Escape' });
    expect(host.escapes).toBe(1);
  });

  it('adds a link from the popover, refuses a script address, and closes on Escape without leaving the text', async () => {
    const { el, host, ready, tool, key, fixture } = await render('See the docs');
    const editor = await ready();
    editor.commands.setTextSelection({ from: 9, to: 13 });
    tool('Link')?.click();
    await fixture.whenStable();
    const pop = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Link"]');
    const address = () => pop()?.querySelector('input') as HTMLInputElement;
    await vi.waitFor(() => expect(document.activeElement).toBe(address()));
    address().value = 'javascript:alert(1)';
    key(address(), { key: 'Enter' });
    await fixture.whenStable();
    expect([
      address().getAttribute('aria-invalid'),
      pop()?.querySelector('.wl-error')?.textContent?.trim(),
    ]).toEqual(['true', 'Only web, mail and same-site addresses can be links.']);
    address().value = 'example.com/docs';
    key(address(), { key: 'Enter' });
    await fixture.whenStable();
    expect(pop()).toBeNull();
    editor.commands.blur();
    await vi.waitFor(() => expect(host.value()).toBe('See the [docs](https://example.com/docs)'));
    tool('Link')?.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(address()?.value).toBe('https://example.com/docs'));
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    address().dispatchEvent(escape);
    document.removeEventListener('keydown', outside);
    await fixture.whenStable();
    expect([
      pop(),
      outside.mock.calls.length,
      host.escapes,
      el.querySelector('.ProseMirror') !== null,
    ]).toEqual([null, 0, 0, true]);
  });

  it('shows and edits the stored Markdown in source mode, and takes it back as the new baseline', async () => {
    const { el, host, ready, tool, fixture } = await render('Plain *text*\n');
    await ready();
    tool('Markdown source')?.click();
    await fixture.whenStable();
    const source = el.querySelector(
      'textarea[aria-label="Description, Markdown source"]',
    ) as HTMLTextAreaElement;
    expect([
      source.value,
      tool('Markdown source')?.getAttribute('aria-pressed'),
      tool('Bold')?.disabled,
    ]).toEqual(['Plain *text*\n', 'true', true]);
    source.value = 'Plain *text*\n\n<kbd>Ctrl</kbd>\n';
    source.dispatchEvent(new Event('input'));
    expect(host.value()).toBe('Plain *text*\n\n<kbd>Ctrl</kbd>\n');
    tool('Markdown source')?.click();
    await fixture.whenStable();
    expect([
      el.querySelector('.wl-editor-source'),
      el.querySelector('.wl-kept')?.textContent,
    ]).toEqual([null, '<kbd>Ctrl</kbd>']);
  });

  it('keeps CRLF line endings when the source is edited', async () => {
    const { el, host, ready, tool, fixture } = await render('a\r\n\r\nb\r\n');
    await ready();
    tool('Markdown source')?.click();
    await fixture.whenStable();
    const source = el.querySelector('.wl-editor-source') as HTMLTextAreaElement;
    source.value = 'a\n\nb!\n';
    source.dispatchEvent(new Event('input'));
    expect(host.value()).toBe('a\r\n\r\nb!\r\n');
  });

  it('loads a value set from outside afresh, as Create another does', async () => {
    const { el, host, ready, fixture } = await render('Old');
    await ready();
    host.field().clear();
    await fixture.whenStable();
    expect([host.value(), el.querySelector('.ProseMirror')?.textContent]).toEqual(['', '']);
    host.value.set('New **text**');
    await fixture.whenStable();
    expect(el.querySelector('.ProseMirror strong')?.textContent).toBe('text');
  });

  it('turns pasted Markdown into content, and keeps what it cannot draw as Markdown', async () => {
    const { el, host, ready } = await render('');
    const editor = await ready();
    const event = {
      clipboardData: {
        getData: (type: string) =>
          type === 'text/plain' ? '## Steps\n\n- one\n\n<kbd>x</kbd>' : '',
      },
    } as unknown as ClipboardEvent;
    expect(
      editor.view.someProp('handlePaste', (paste) =>
        paste(editor.view, event, editor.state.doc.slice(0)),
      ),
    ).toBe(true);
    expect([
      el.querySelector('.ProseMirror h2')?.textContent,
      el.querySelector('.ProseMirror li')?.textContent,
    ]).toEqual(['Steps', 'one']);
    editor.commands.blur();
    await vi.waitFor(() => expect(host.value()).toBe('## Steps\n\n- one\n\n<kbd>x</kbd>'));
  });

  it('leaves Tab and Shift+Tab on a task box to the browser, and Space ticks it with focus kept there (B3)', async () => {
    const { el, host, ready, key, fixture } = await render(
      'Tasks:\n\n- [ ] task a\n- [ ] task b\n',
    );
    const editor = await ready();
    const box = el.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    box.focus();
    const before = editor.state.doc;
    expect([
      key(box, { key: 'Tab', shiftKey: true }),
      key(box, { key: 'Tab' }),
      editor.state.doc.eq(before),
    ]).toEqual([true, true, true]); // not cancelled: the browser moves focus
    box.click(); // what Space does on a focused checkbox
    await fixture.whenStable();
    expect(document.activeElement).toBe(box);
    editor.commands.blur();
    await vi.waitFor(() => expect(host.value()).toBe('Tasks:\n\n- [x] task a\n- [ ] task b\n'));
  });

  it('takes Ctrl/⌘+Enter, Escape and Alt+F10 on a task box as in the text (KEYBOARD-4)', async () => {
    const { el, host, ready, key, tool } = await render('- [ ] task a\n');
    await ready();
    const box = el.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    box.focus();
    key(box, { key: 'Enter', ctrlKey: true });
    key(box, { key: 'Escape' });
    box.focus();
    key(box, { key: 'F10', altKey: true });
    expect([host.commits, host.escapes, document.activeElement === tool('Bold')]).toEqual([
      1,
      1,
      true,
    ]);
  });

  it('stays open when Tab reaches an end of the link popover, where the trap sends focus round (KEYBOARD-3; the round trip itself is checked in the browser flow)', async () => {
    const { ready, tool, fixture } = await render('See the docs');
    const editor = await ready();
    editor.commands.setTextSelection({ from: 9, to: 13 });
    tool('Link')?.click();
    await fixture.whenStable();
    const pop = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Link"]');
    await vi.waitFor(() => expect(document.activeElement).toBe(pop()?.querySelector('input')));
    // Tab past the last control lands on the trap's end anchor, which sends focus round to the first.
    const anchor = pop()!.parentElement!.querySelector<HTMLElement>(
      '.cdk-focus-trap-anchor:last-child',
    )!;
    anchor.focus();
    await fixture.whenStable();
    expect(pop()).not.toBeNull();
  });

  it('reaches the toolbar from anywhere in the text with Alt+F10, which the toolbar says, and commits from it with Ctrl/⌘+Enter (I6, I7)', async () => {
    const { el, host, ready, tool, key } = await render('- one\n- two\n');
    const editor = await ready();
    editor.commands.setTextSelection(4);
    key(editor.view.dom, { key: 'F10', altKey: true });
    const bar = el.querySelector('[role="toolbar"]')!;
    expect([
      document.activeElement === tool('Bold'),
      bar.getAttribute('aria-keyshortcuts'),
      bar.getAttribute('aria-description'),
    ]).toEqual([true, 'Alt+F10', expect.stringContaining('Alt+F10')]);
    key(tool('Bold')!, { key: 'Enter', ctrlKey: true });
    expect(host.commits).toBe(1);
  });

  it('reads only after a lost role, still a stop to select in by keyboard, with the toolbar off and nothing typed taken (KEYBOARD-8)', async () => {
    const { el, host, ready, fixture, key } = await render('Mine\n\n- [ ] task\n');
    const editor = await ready();
    host.readOnly.set(true);
    await fixture.whenStable();
    const dom = el.querySelector<HTMLElement>('.ProseMirror')!;
    const before = editor.state.doc;
    editor.commands.insertContent('typed');
    editor.commands.toggleBold();
    const box = el.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    box.click();
    const typing = new InputEvent('beforeinput', {
      inputType: 'insertText',
      data: 'x',
      bubbles: true,
      cancelable: true,
    });
    dom.dispatchEvent(typing);
    editor.commands.setTextSelection({ from: 1, to: 3 });
    const tab = key(dom, { key: 'Tab' }); // not cancelled: the browser moves focus on
    expect([
      tab,
      dom.getAttribute('contenteditable'),
      dom.getAttribute('aria-readonly'),
      dom.getAttribute('tabindex'),
      editor.state.doc.eq(before),
      box.checked,
      typing.defaultPrevented,
      editor.state.selection.empty,
      [...el.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')].every(
        (b) => b.disabled,
      ),
    ]).toEqual([true, 'true', 'true', '0', true, false, true, false, true]);
    host.readOnly.set(false);
    await fixture.whenStable();
    editor.commands.insertContent('!');
    expect([dom.getAttribute('aria-readonly'), editor.state.doc.eq(before)]).toEqual([null, false]);
  });

  it('takes nothing typed while locked (a send on its way), its toolbar and look unchanged, and takes typing again once unlocked', async () => {
    const { el, host, ready, fixture } = await render('First part.');
    const editor = await ready();
    const tools = () =>
      [...el.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')].map((b) => b.disabled);
    const open = tools();
    host.locked.set(true);
    await fixture.whenStable();
    const dom = el.querySelector<HTMLElement>('.ProseMirror')!;
    const before = editor.state.doc;
    editor.commands.insertContent(' Typed while sending.');
    const typing = new InputEvent('beforeinput', {
      inputType: 'insertText',
      data: 'x',
      bubbles: true,
      cancelable: true,
    });
    dom.dispatchEvent(typing);
    expect([
      editor.state.doc.eq(before),
      typing.defaultPrevented,
      dom.getAttribute('aria-readonly'),
      open.length > 0 && tools().join() === open.join(),
    ]).toEqual([true, true, null, true]);
    host.locked.set(false);
    await fixture.whenStable();
    editor.commands.insertContent('!');
    expect(editor.state.doc.eq(before)).toBe(false);
  });
});

describe('files in the text (attachments design, "Adding a file")', () => {
  @Component({
    imports: [DescriptionField],
    template: `<app-description-field [(value)]="value" [files]="'description'" />`,
  })
  class FilesHost {
    readonly value = signal('Before.');
  }

  afterEach(() => vi.restoreAllMocks());

  it('puts a pasted picture in the text under its final address from the first moment, never a blob:, and takes it out when its upload stops', async () => {
    const { AttachmentsStore } = await import('../attachments/attachments.store');
    const { FakeXhr, fileList, provideFakeXhr } = await import('../attachments/testing');
    const { provideRouter } = await import('@angular/router');
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      fakeServer({ 'GET /issues/DSP-221/attachments': { status: 200, body: fileList([]) } }).fetch,
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: DESCRIPTION_EDITOR, useValue: realEditor },
        provideRouter([]),
        AttachmentsStore,
        provideFakeXhr(),
      ],
    });
    const files = TestBed.inject(AttachmentsStore);
    await files.load('DSP-221');
    const fixture = TestBed.createComponent(FilesHost);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect((fixture.nativeElement as HTMLElement).querySelector('.ProseMirror')).not.toBeNull(),
    );
    const el = fixture.nativeElement as HTMLElement;
    const editor = (el.querySelector('.ProseMirror') as HTMLElement & { editor: Editor }).editor;
    editor.commands.focus('end');
    const photo = new File(['x'], 'bay]7.jpg');
    const event = {
      clipboardData: { files: [photo], getData: () => '' },
      preventDefault: () => undefined,
    } as unknown as ClipboardEvent;
    expect(
      editor.view.someProp('handlePaste', (paste) =>
        paste(editor.view, event, editor.state.doc.slice(0)),
      ),
    ).toBe(true);
    const id = FakeXhr.made[0]!.query()['id']!;
    editor.commands.blur();
    await vi.waitFor(() =>
      expect(fixture.componentInstance.value()).toBe(
        `Before.![bay\\]7.jpg](/api/v1/attachments/${id})`,
      ),
    );
    expect(FakeXhr.made[0]!.query()['held']).toBe('true');
    FakeXhr.made[0]!.abort();
    await vi.waitFor(() => expect(el.querySelector('.ProseMirror img')).toBeNull());
    fixture.nativeElement.remove();
  });

  /** The open editor in a card as the description's stands (its head above the text), over the issue's files. */
  @Component({ selector: 'app-description-card', template: `<ng-content />` })
  class Card {}
  @Component({
    imports: [Card, DescriptionField, FileStrip],
    template: `<app-description-card
      ><h2 i18n>Description</h2>
      <app-description-field [(value)]="value" [files]="target()" /><app-file-strip
    /></app-description-card>`,
  })
  class CardHost {
    readonly value = signal('Before.');
    readonly target = signal<'description' | 'comment'>('description');
  }

  async function inCard(
    value = 'Before.',
    target: 'description' | 'comment' = 'description',
    items: readonly Attachment[] = [],
  ) {
    const { AttachmentsStore } = await import('../attachments/attachments.store');
    const { FakeXhr, fileList, provideFakeXhr } = await import('../attachments/testing');
    const { provideRouter } = await import('@angular/router');
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      fakeServer({ 'GET /issues/DSP-221/attachments': { status: 200, body: fileList(items) } })
        .fetch,
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: DESCRIPTION_EDITOR, useValue: realEditor },
        provideRouter([]),
        AttachmentsStore,
        provideFakeXhr(),
      ],
    });
    const files = TestBed.inject(AttachmentsStore);
    await files.load('DSP-221');
    const fixture = TestBed.createComponent(CardHost);
    fixture.componentInstance.value.set(value);
    fixture.componentInstance.target.set(target);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await fixture.whenStable();
    await vi.waitFor(() => expect(el.querySelector('.ProseMirror')).not.toBeNull());
    const editor = (el.querySelector('.ProseMirror') as HTMLElement & { editor: Editor }).editor;
    editor.commands.focus('end');
    const paste = (files: File[], data: Record<string, string> = {}) =>
      editor.view.someProp('handlePaste', (handle) =>
        handle(
          editor.view,
          {
            clipboardData: { files, getData: (type: string) => data[type] ?? '' },
            preventDefault: () => undefined,
          } as unknown as ClipboardEvent,
          editor.state.doc.slice(0),
        ),
      ) ?? false;
    return { el, editor, files, fixture, paste, made: () => FakeXhr.made };
  }

  afterEach(() => document.body.replaceChildren());

  it('takes a pasted file unless the paste carries text: a copied table’s picture beside its text pastes the text', async () => {
    const { paste, made } = await inCard();
    const shot = new File(['x'], 'screenshot.png');
    expect([
      paste([shot]),
      made().length,
      paste([shot], { 'text/html': '<meta charset="utf-8"><img src="https://example.com/a.png">' }),
      made().length,
      paste([shot], { 'text/plain': 'pad-sizes.csv' }),
      made().length,
    ]).toEqual([true, 1, true, 2, true, 3]);
    paste([shot], {
      'text/html': '<style>td { color: red }</style><table><tr><td>Bay 7</td></tr></table>',
      'text/plain': 'Bay 7',
    });
    expect(made().length).toBe(3);
  });

  it('puts a file dropped on the card off its text (the head, the toolbar) into the text, at its end', async () => {
    const { el, made, fixture } = await inCard();
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', {
      value: { types: ['Files'], files: [new File(['x'], 'bay-7-photo.jpg')] },
    });
    el.querySelector('h2')!.dispatchEvent(drop);
    const id = made()[0]?.query()['id'];
    expect([drop.defaultPrevented, made()[0]?.query()['held']]).toEqual([true, 'true']);
    await vi.waitFor(() =>
      expect(fixture.componentInstance.value()).toBe(
        `Before.![bay-7-photo.jpg](/api/v1/attachments/${id})`,
      ),
    );
  });

  // Files D review minor 8: with the Markdown source shown the card takes a file that is not a picture (to the issue's strip) and leaves a picture to the veil, as before; what it takes it takes once.
  it('with the Markdown source shown, takes a PDF dropped on the card once, and leaves a picture to the issue’s veil', async () => {
    const { el, made, fixture } = await inCard();
    el.querySelector<HTMLButtonElement>('button[aria-label="Markdown source"]')!.click();
    await fixture.whenStable();
    const dropOnHead = (file: File) => {
      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], files: [file] } });
      el.querySelector('h2')!.dispatchEvent(drop);
      return [drop.defaultPrevented, made().map((xhr) => xhr.query()['name'])];
    };
    expect([
      dropOnHead(new File(['x'], 'bay-7-photo.png')),
      dropOnHead(new File(['%PDF'], 'handover.pdf')),
      fixture.componentInstance.value(),
    ]).toEqual([[false, []], [true, ['handover.pdf']], 'Before.']);
  });

  it('draws a file of the issue only while it is live; any other file draws nothing', async () => {
    const { PAD_AFTER_FIX } = await import('../attachments/testing');
    const GHOST = '019ad2c0-0000-7000-8000-0000000000ee';
    const { el } = await inCard(
      `![pad-after-fix.png](/api/v1/attachments/${PAD_AFTER_FIX.id}) ![ghost.png](/api/v1/attachments/${GHOST})`,
      'description',
      [PAD_AFTER_FIX],
    );
    expect(
      [...el.querySelectorAll<HTMLElement>('.wl-file-image')].map((view) => [
        view.hidden,
        view.querySelector('img')?.getAttribute('src') ?? null,
      ]),
    ).toEqual([
      [false, `/api/v1/attachments/${PAD_AFTER_FIX.id}`],
      [true, null],
    ]);
  });

  it('draws a picture from another host as a link to it, with or without the issue’s files, and the oracle reads that as the picture', async () => {
    const { canonical } = await import('./description-drawing');
    const { descriptionExtensions } = await import('./description-schema');
    const { loadDescription } = await import('./description-save');
    const { Editor } = await import('@tiptap/core');
    const source = '![map](https://example.com/map.png)';
    const { el } = await inCard(source, 'description');
    const bare = new Editor({
      element: document.createElement('div'),
      extensions: descriptionExtensions(),
      injectCSS: false,
    });
    loadDescription(bare, source);
    const drawn = canonical({
      html: '<p><img src="https://example.com/map.png" alt="map"></p>',
      fromEditor: false,
    });
    expect(
      [el.querySelector('.ProseMirror')!, bare.view.dom].map((view) => [
        view.querySelector('img:not(.ProseMirror-separator)'),
        [...view.querySelectorAll('a')].map((link) => [
          link.getAttribute('href'),
          link.textContent,
        ]),
        canonical({ html: view.innerHTML, fromEditor: true }) === drawn,
      ]),
    ).toEqual(Array(2).fill([null, [['https://example.com/map.png', 'map']], true]));
    // Not followed from inside the text being written.
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    el.querySelector('.ProseMirror a')!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    bare.destroy();
  });

  it('on the issue, a file that is not a picture goes to the issue’s files as Attach a file sends it, never into the text; a picture still lands in it', async () => {
    const { paste, files, editor, el, made, fixture } = await inCard('Sheets:');
    paste([new File(['%PDF'], 'handover.pdf'), new File(['x'], 'walkthrough.mp4')]);
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', {
      value: { types: ['Files'], files: [new File(['x'], 'pad-sizes.csv')] },
    });
    el.querySelector('h2')!.dispatchEvent(drop);
    paste([new File(['x'], 'bay-7-photo.jpg')]);
    expect([
      files.uploads().map((each) => [each.name, each.target]),
      made().map((xhr) => xhr.query()['held']),
      files.composerIds(),
      editor.getText(),
      editor.getHTML().match(/\/api\/v1\/attachments\//g)?.length,
    ]).toEqual([
      [
        ['bay-7-photo.jpg', 'description'],
        ['pad-sizes.csv', 'issue'],
        ['walkthrough.mp4', 'issue'],
        ['handover.pdf', 'issue'],
      ],
      [undefined, undefined, undefined, 'true'],
      [],
      'Sheets:',
      1,
    ]);
    await fixture.whenStable();
  });

  it('says “Added handover.pdf” when the file’s row in the strip is out of sight once drawn, and nothing when it is in view (review I1)', async () => {
    const { paste, files, el, fixture } = await inCard('Sheets:');
    const said = vi.spyOn(TestBed.inject(ToastService), 'show');
    const strip = vi.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect');
    strip.mockReturnValue(new DOMRect(0, 1734, 600, 32));
    paste([new File(['%PDF'], 'handover.pdf')]);
    await fixture.whenStable();
    expect([
      el.querySelectorAll('app-file-strip li[data-file]').length,
      said.mock.calls.map((call) => call[5]),
    ]).toEqual([1, [[{ text: 'Added ' }, { text: 'handover.pdf', bold: true }]]]);
    said.mockClear();
    strip.mockReturnValue(new DOMRect(0, 400, 600, 32));
    paste([new File(['x'], 'pad-sizes.csv')]);
    await fixture.whenStable();
    expect([files.issueUploads().length, said.mock.calls]).toEqual([2, []]);
  });

  it('says a refused file in the editor’s foot line, whatever its kind would be', async () => {
    const { paste, files, made } = await inCard('Sheets:');
    paste([new File(['MZ'], 'run.exe'), new File(['%PDF'], 'handover.pdf')]);
    expect([files.footLine(), made().length]).toEqual([
      { target: 'description', text: 'run.exe: This kind is not allowed.' },
      1,
    ]);
  });

  it('in a comment being written, a file that is not a picture stands as a row, never a link in the text', async () => {
    const { paste, files, editor } = await inCard('Sizes:', 'comment');
    paste([new File(['x'], 'pad-sizes.csv')]);
    expect([files.composerIds().length, editor.getText(), editor.getHTML()]).toEqual([
      1,
      'Sizes:',
      expect.not.stringContaining('/api/v1/attachments/'),
    ]);
  });
});
