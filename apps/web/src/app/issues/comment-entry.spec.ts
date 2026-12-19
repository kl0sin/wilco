import { Clipboard } from '@angular/cdk/clipboard';
import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Comment } from '@wilco/contracts';
import { CommentEntry } from './comment-entry';
import { DESCRIPTION_EDITOR } from './description-field';
import hostile from './description-hostile.json';
import { MarkdownView } from './markdown-view';

const ANNA = { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null };
const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const JAN = { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null };
const ID = '019aa0c0-0000-7000-8000-000000000901';
const comment = (extra: Partial<Comment> = {}): Comment => ({
  id: ID,
  issueKey: 'DSP-14',
  author: ANNA,
  occurredAt: '2026-11-24T10:12:00.000Z',
  via: 'web',
  clientName: null,
  body: 'The arrival window is **two hours** off in Lisbon.',
  version: 1,
  editedAt: null,
  deleted: null,
  health: null,
  ...extra,
});
const LINK = `https://wilco.example/issues/DSP-14#comment-${ID}`;

/** Script, handlers, styles and schemes the sanitizer and `renderMarkdown` must refuse, beside the description's hostile corpus. */
const ATTACKS = [
  '<script>alert(1)</script> after',
  '<img src="https://example.com/a.png" onerror="alert(1)">',
  '[click](javascript:alert(1))',
  '<a href="javascript:alert(1)">raw</a>',
  '<iframe src="https://example.com"></iframe>',
  '<span style="color:red">styled</span>',
  '![x](javascript:alert(1))',
  '<svg onload="alert(1)"></svg>',
];

@Component({
  imports: [CommentEntry],
  template: `<ol class="wl-entries">
    <li
      appCommentEntry
      [comment]="comment()"
      [link]="link"
      [mayEdit]="mayEdit()"
      [mayDelete]="mayDelete()"
      [editLocked]="editLocked()"
      [deleting]="deleting()"
      [editing]="editing()"
      [editBusy]="editBusy()"
      [editStatus]="editStatus()"
      [editReadOnly]="editReadOnly()"
      [editRestored]="editRestored()"
      [editKept]="editKept()"
      [waiting]="waiting()"
      (nothingToAnswer)="events.push('nothing:' + $event)"
      [(editText)]="editText"
      (copied)="copied.push($event)"
      (follow)="followed.push($event)"
      (edit)="events.push('edit:' + $event)"
      (remove)="events.push('remove:' + $event)"
      (editSave)="events.push('save')"
      (editCancel)="events.push('cancel')"
      (editEscape)="events.push('escape')"
    ></li>
  </ol>`,
})
class Host {
  readonly comment = signal(comment());
  readonly link = LINK;
  readonly copied: boolean[] = [];
  readonly followed: string[] = [];
  readonly mayEdit = signal(false);
  readonly mayDelete = signal(false);
  readonly editLocked = signal(false);
  readonly deleting = signal(false);
  readonly editing = signal(false);
  readonly editBusy = signal(false);
  readonly editStatus = signal<string | null>(null);
  readonly editReadOnly = signal(false);
  readonly editRestored = signal(false);
  readonly editKept = signal(false);
  readonly waiting = signal(false);
  readonly editText = signal('');
  readonly entry = viewChild.required(CommentEntry);
  readonly events: string[] = [];
}

async function render(shown: Comment, copies = true) {
  TestBed.resetTestingModule();
  const copy = vi.fn(() => copies);
  TestBed.configureTestingModule({
    providers: [
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      { provide: Clipboard, useValue: { copy } },
      // The editor's loader never answers: an edit is the plain text area, and no chunk is needed.
      { provide: DESCRIPTION_EDITOR, useValue: () => new Promise(() => undefined) },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.comment.set(shown);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const row = el.querySelector('li') as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  return { fixture, el, row, text, copy, host: fixture.componentInstance };
}

/** What `app-markdown` alone renders for this source: the description's read path. */
async function described(source: string): Promise<string> {
  const fixture = TestBed.createComponent(MarkdownView);
  fixture.componentRef.setInput('source', source);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).querySelector('.prose')?.innerHTML ?? '';
}

describe('CommentEntry', () => {
  // For you plan task 4c.3: the quiet release beside the comment whose mention of the person waits.
  it('draws "Nothing to answer" after the body only while its mention waits, and says which comment', async () => {
    const { fixture, row, text, host } = await render(comment());
    expect(row.querySelector('button.answer')).toBeNull();
    host.waiting.set(true);
    await fixture.whenStable();
    const button = row.querySelector<HTMLButtonElement>('button.answer')!;
    expect([
      text(button),
      button.getAttribute('aria-keyshortcuts'),
      button.classList.contains('wl-link'),
      button.previousElementSibling?.tagName,
    ]).toEqual(['Nothing to answer', 'X', true, 'APP-MARKDOWN']);
    button.click();
    expect(host.events).toEqual([`nothing:${ID}`]);
  });

  it('is the li itself, named by the comment id and focusable from script only', async () => {
    const { row } = await render(comment());
    expect([
      row.parentElement?.tagName,
      row.id,
      row.getAttribute('tabindex'),
      row.querySelector('li[appCommentEntry]'),
    ]).toEqual(['OL', `comment-${ID}`, '-1', null]);
  });

  it('marks a reply the customer sees, and draws a customer’s comment with their company and its text as Markdown (Customer Service plan, Task 7; owner, 2026-12-17)', async () => {
    const reply = await render(comment({ visibility: 'public' }));
    expect(reply.text(reply.row.querySelector('.first'))).toBe(
      'Anna K. replied to the customer Customer sees this web',
    );
    const theirs = await render(
      comment({
        via: 'portal',
        visibility: 'public',
        customer: { company: 'Northwind Logistics' },
        body: '@Piotr see **this** [link](https://example.com)\nAsk [@Anna K.](mention:user/019aa0c0-0000-7000-8000-000000000001)',
      }),
    );
    expect(theirs.text(theirs.row.querySelector('.first'))).toBe(
      'Anna K. · Northwind Logistics wrote in the portal Customer sees this',
    );
    // Written in the same description editor as the team's text, drawn as the same Markdown.
    expect(theirs.row.querySelector('app-markdown strong')?.textContent).toBe('this');
    // Drawn by the outsider's rules (review of the evening, I1): a hand-written mention is its words, never a chip; a single line break stays.
    expect(theirs.row.querySelector('app-markdown .wl-mention')).toBeNull();
    expect(theirs.row.querySelector('app-markdown br')).not.toBeNull();
  });

  it('says who commented and over which channel, with the client when there is one', async () => {
    const web = await render(comment());
    expect([
      web.text(web.row.querySelector('.first')),
      web.text(web.row.querySelector('.who')),
      web.text(web.row.querySelector('.via')),
    ]).toEqual(['Anna K. commented web', 'Anna K.', 'web']);
    const mcp = await render(comment({ via: 'mcp', clientName: 'Shift helper' }));
    expect([
      mcp.text(mcp.row.querySelector('.via')),
      mcp.text(mcp.row.querySelector('.client')),
    ]).toEqual(['over MCP · Shift helper', 'Shift helper']);
  });

  it('links its time to the comment, in the change rows’ format', async () => {
    const { row, text } = await render(comment());
    const link = row.querySelector('.meta a.when');
    const time = link?.querySelector('time');
    expect([
      link?.getAttribute('href'),
      link?.getAttribute('title'),
      time?.getAttribute('datetime'),
      text(time),
      row.querySelector(':scope > time'),
    ]).toEqual([
      LINK,
      'Link to this comment',
      '2026-11-24T10:12:00.000Z',
      'Tue 24 Nov, 10:12',
      null,
    ]);
  });

  it('marks an edited comment with its edit time, said too, and an unedited one not at all', async () => {
    const edited = await render(comment({ editedAt: '2026-11-24T10:20:00.000Z', version: 2 }));
    const mark = edited.row.querySelector('.edited');
    expect([
      mark?.getAttribute('title'),
      edited.text(mark?.querySelector('[aria-hidden="true"]')),
      edited.text(mark?.querySelector('.tw\\:sr-only')),
    ]).toEqual(['Edited Tue 24 Nov, 10:20', 'edited', 'Edited Tue 24 Nov, 10:20']);
    const plain = await render(comment());
    expect(plain.row.querySelector('.edited')).toBeNull();
  });

  it('puts the actions, the edited mark and the time in that order in one third cell', async () => {
    const { row } = await render(comment({ editedAt: '2026-11-24T10:20:00.000Z' }));
    const meta = row.querySelector(':scope > .meta');
    expect(
      [...(meta?.children ?? [])].map((child) =>
        ['more', 'edited', 'when'].find((name) => child.classList.contains(name)),
      ),
    ).toEqual(['more', 'edited', 'when']);
  });

  it('names "⋯" by the author and time, and its menu holds Copy link only', async () => {
    const { fixture, row } = await render(comment());
    const more = row.querySelector<HTMLButtonElement>('button.more');
    expect(more?.getAttribute('aria-label')).toBe(
      "Actions for Anna K.'s comment, Tue 24 Nov, 10:12",
    );
    more?.click();
    await fixture.whenStable();
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((item) =>
      item.textContent?.trim(),
    );
    expect(items).toEqual(['Copy link']);
  });

  it('copies the link and tells the page whether the clipboard took it', async () => {
    for (const works of [true, false]) {
      const { fixture, row, copy, host } = await render(comment(), works);
      row.querySelector<HTMLButtonElement>('button.more')?.click();
      await fixture.whenStable();
      document.querySelector<HTMLElement>('[role="menuitem"]')?.click();
      await fixture.whenStable();
      expect([copy.mock.calls, host.copied]).toEqual([[[LINK]], [works]]);
    }
  });

  it('follows a plain left click on its time itself, and leaves a modified or middle click to the browser', async () => {
    const { row, host } = await render(comment());
    const link = row.querySelector('a.when') as HTMLAnchorElement;
    const click = (init: MouseEventInit) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
      link.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const plain = click({ button: 0 });
    const followedPlain = [...host.followed];
    const modified = [
      click({ button: 0, ctrlKey: true }),
      click({ button: 0, metaKey: true }),
      click({ button: 0, shiftKey: true }),
      click({ button: 0, altKey: true }),
      click({ button: 1 }),
    ];
    expect([plain, followedPlain, modified, host.followed]).toEqual([
      true,
      [ID],
      [false, false, false, false, false],
      [ID],
    ]);
  });

  it('renders the body through app-markdown, spanning the body and time columns', async () => {
    const { row, text } = await render(comment());
    const body = row.querySelector(':scope > app-markdown');
    expect([text(body?.querySelector('.prose strong')), body?.classList.contains('text')]).toEqual([
      'two hours',
      true,
    ]);
  });

  it('draws a comment its author deleted as a quiet line, with no body and no actions', async () => {
    const gone = comment({
      author: JAN,
      body: '',
      deleted: { at: '2026-11-24T11:02:00.000Z', by: JAN, via: 'web', clientName: null },
    });
    const { row, text } = await render(gone);
    const time = row.querySelector(':scope > time');
    expect([
      text(row.querySelector('.first')),
      row.classList.contains('deleted'),
      row.querySelector(':scope > .face')?.classList.contains('quiet'),
      row.querySelector('app-markdown'),
      row.querySelector('button'),
      row.querySelector('a'),
      time?.getAttribute('datetime'),
      time?.getAttribute('title'),
      text(time?.querySelector('.tw\\:sr-only')),
    ]).toEqual([
      'Jan S. deleted a comment web',
      true,
      true,
      null,
      null,
      null,
      '2026-11-24T10:12:00.000Z',
      'deleted Tue 24 Nov, 11:02',
      'deleted Tue 24 Nov, 11:02',
    ]);
  });

  it('draws a comment an Admin deleted with the Admin’s face and words, and the delete’s channel', async () => {
    const gone = comment({
      author: JAN,
      body: '',
      deleted: {
        at: '2026-11-24T11:02:00.000Z',
        by: PIOTR,
        via: 'mcp',
        clientName: 'Shift helper',
      },
    });
    const { row, text } = await render(gone);
    expect([
      text(row.querySelector('.first')),
      text(row.querySelector('.who')),
      text(row.querySelector('.via')),
    ]).toEqual([
      "Piotr deleted Jan S.'s comment over MCP · Shift helper",
      'Piotr',
      'over MCP · Shift helper',
    ]);
  });

  it('never renders a body for a deleted comment, even one a forged answer sent', async () => {
    const forged = comment({
      body: 'SECRET-MARKER text that was removed',
      deleted: { at: '2026-11-24T11:02:00.000Z', by: ANNA, via: 'web', clientName: null },
    });
    const { row } = await render(forged);
    expect([row.querySelector('app-markdown'), row.outerHTML.includes('SECRET-MARKER')]).toEqual([
      null,
      false,
    ]);
  });

  it('renders every hostile document exactly as the description does, and nothing that runs', async () => {
    const documents = [...hostile.map((each) => each.markdown), ...ATTACKS];
    for (const source of documents) {
      const { row } = await render(comment({ body: source }));
      const prose = row.querySelector('app-markdown .prose') as HTMLElement;
      expect(prose.innerHTML).toBe(await described(source));
      expect([
        prose.querySelector('script, iframe, object, embed, svg, style'),
        [...prose.querySelectorAll('*')].flatMap((node) =>
          [...node.attributes]
            .map((attribute) => attribute.name)
            .filter((name) => name.startsWith('on') || name === 'style'),
        ),
        [...prose.querySelectorAll('[href], [src]')].filter((node) =>
          /^\s*javascript:/i.test(node.getAttribute('href') ?? node.getAttribute('src') ?? ''),
        ),
      ]).toEqual([null, [], []]);
    }
  });
  describe('Edit and Delete in the row', () => {
    /** The open menu, in order: items by their words, a separator as "|", an unavailable item marked "(unavailable)". */
    async function menu(fixture: Awaited<ReturnType<typeof render>>['fixture'], row: HTMLElement) {
      row.querySelector<HTMLButtonElement>('button.more')?.click();
      await fixture.whenStable();
      return [...document.querySelectorAll('[role="menuitem"], [role="separator"]')].map((node) =>
        node.getAttribute('role') === 'separator'
          ? '|'
          : `${node.textContent?.trim()}${node.getAttribute('aria-disabled') === 'true' ? ' (unavailable)' : ''}`,
      );
    }
    const settle = async (fixture: Awaited<ReturnType<typeof render>>['fixture']) => {
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const PIOTRS = comment({ author: PIOTR });

    it.each([
      ['the author, a Member', true, true, ['Edit', 'Copy link', '|', 'Delete…']],
      ['another Member', false, false, ['Copy link']],
      ['an Admin on another’s comment', false, true, ['Copy link', '|', 'Delete…']],
      ['a Viewer', false, false, ['Copy link']],
    ] as const)('offers %s the items of their role', async (_, mayEdit, mayDelete, items) => {
      const { fixture, row, host } = await render(comment());
      host.mayEdit.set(mayEdit);
      host.mayDelete.set(mayDelete);
      await settle(fixture);
      expect(await menu(fixture, row)).toEqual(items);
    });

    it('paints Delete… as a danger item, and asks for the edit and the delete by the comment id', async () => {
      const { fixture, row, host } = await render(comment());
      host.mayEdit.set(true);
      host.mayDelete.set(true);
      await settle(fixture);
      await menu(fixture, row);
      const item = (words: string) =>
        [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
          (node) => node.textContent?.trim() === words,
        );
      expect(item('Delete…')?.classList.contains('wl-menu-item--danger')).toBe(true);
      item('Delete…')?.click();
      await fixture.whenStable();
      await menu(fixture, row);
      item('Edit')?.click();
      expect(host.events).toEqual([`remove:${ID}`, `edit:${ID}`]);
    });

    it('makes Edit unavailable while another comment is being edited', async () => {
      const { fixture, row, host } = await render(comment());
      host.mayEdit.set(true);
      host.editLocked.set(true);
      await settle(fixture);
      expect(await menu(fixture, row)).toEqual(['Edit (unavailable)', 'Copy link']);
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')][0]?.click();
      expect(host.events).toEqual([]);
    });

    it('holds "⋯" while its delete runs', async () => {
      const { fixture, row, host } = await render(comment());
      host.mayDelete.set(true);
      host.deleting.set(true);
      await settle(fixture);
      const more = row.querySelector<HTMLButtonElement>('button.more');
      more?.click();
      await fixture.whenStable();
      expect([
        document.querySelectorAll('[role="menuitem"]').length,
        more?.getAttribute('aria-disabled'),
      ]).toEqual([0, 'true']);
    });

    it('edits in place: the form for the body, the face, first line and time kept, "⋯" hidden, the caret at the end', async () => {
      const { fixture, row, host, text } = await render(
        comment({ editedAt: '2026-11-24T10:20:00.000Z' }),
      );
      host.mayEdit.set(true);
      host.editing.set(true);
      host.editText.set('The arrival window is **two hours** off.');
      await settle(fixture);
      const area = row.querySelector('textarea') as HTMLTextAreaElement;
      host.entry().focusForm();
      expect([
        row.querySelector('app-markdown'),
        row.querySelector('button.more'),
        text(row.querySelector('.first')),
        !!row.querySelector(':scope > .face app-face'),
        !!row.querySelector('.meta .edited'),
        !!row.querySelector('.meta a.when'),
        row.querySelector(':scope > app-comment-form')?.classList.contains('text'),
        area.getAttribute('aria-label'),
        area.value,
        document.activeElement === area,
        area.selectionStart,
      ]).toEqual([
        null,
        null,
        'Anna K. commented web',
        true,
        true,
        true,
        true,
        'Edit comment',
        'The arrival window is **two hours** off.',
        true,
        area.value.length,
      ]);
    });

    it('passes typing, Save and Cancel out, with Save busy while saving and the status line', async () => {
      const { fixture, row, host } = await render(comment());
      host.mayEdit.set(true);
      host.editing.set(true);
      host.editText.set('Found it.');
      host.editStatus.set('Not saved: this comment changed meanwhile.');
      await settle(fixture);
      const area = row.querySelector('textarea') as HTMLTextAreaElement;
      area.value = 'Found it, twice.';
      area.dispatchEvent(new Event('input'));
      const button = (words: string) =>
        [...row.querySelectorAll('button')].find((node) =>
          node.textContent?.trim().startsWith(words),
        );
      button('Save')?.click();
      button('Cancel')?.click();
      expect([
        host.editText(),
        host.events,
        row.querySelector('.status')?.textContent?.trim(),
      ]).toEqual([
        'Found it, twice.',
        ['save', 'cancel'],
        'Not saved: this comment changed meanwhile.',
      ]);
      host.editBusy.set(true);
      await settle(fixture);
      button('Save')?.click();
      expect([button('Save')?.getAttribute('aria-busy'), host.events.length]).toEqual(['true', 2]);
    });

    it('passes Escape out as a keep, apart from Cancel', async () => {
      const { fixture, row, host } = await render(comment());
      host.mayEdit.set(true);
      host.editing.set(true);
      host.editText.set('Found it.');
      await settle(fixture);
      row
        .querySelector('textarea')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(host.events).toEqual(['escape']);
    });

    it('says "Draft kept" in the third cell after "⋯", as plain text with the clock, only while not editing', async () => {
      const { fixture, row, host, text } = await render(comment());
      host.mayEdit.set(true);
      expect(row.querySelector('.kept')).toBeNull();
      host.editKept.set(true);
      await settle(fixture);
      const kept = row.querySelector('.kept');
      expect([
        text(kept),
        kept?.tagName,
        kept?.querySelector('app-icon')?.getAttribute('name'),
        kept?.parentElement?.className,
        kept?.previousElementSibling?.classList.contains('more'),
      ]).toEqual(['Draft kept', 'SPAN', 'clock', 'meta', true]);
      host.editing.set(true);
      await settle(fixture);
      expect(row.querySelector('.kept')).toBeNull();
    });

    it('keeps an open edit with its text, read-only with Close only, when the right to edit is lost', async () => {
      const { fixture, row, host } = await render(comment());
      host.mayEdit.set(true);
      host.editing.set(true);
      host.editText.set('Typed before the role went');
      await settle(fixture);
      host.mayEdit.set(false);
      host.editReadOnly.set(true);
      await settle(fixture);
      const area = row.querySelector('textarea') as HTMLTextAreaElement;
      const names = [...row.querySelectorAll('button')].map((node) => node.textContent?.trim());
      expect([area.value, area.readOnly, names]).toEqual([
        'Typed before the role went',
        true,
        ['Close'],
      ]);
    });

    it.each([
      [
        'deleted',
        comment({
          body: '',
          deleted: { at: '2026-11-24T11:02:00.000Z', by: PIOTR, via: 'web', clientName: null },
        }),
      ],
      ['gone', comment({ body: '' })],
    ])(
      'on a %s comment, keeps the read-only form with the typed text and no app-markdown; the deleted line only after Close',
      async (kind, shown) => {
        const { fixture, row, host, text } = await render(comment());
        host.mayEdit.set(true);
        host.editing.set(true);
        host.editText.set('My change, typed while it went');
        await settle(fixture);
        host.comment.set(shown);
        host.mayEdit.set(false);
        host.editReadOnly.set(true);
        await settle(fixture);
        const area = row.querySelector('textarea') as HTMLTextAreaElement;
        expect([
          area.value,
          area.readOnly,
          row.querySelector('app-markdown'),
          row.classList.contains('deleted'),
          row.querySelector('button.more'),
        ]).toEqual(['My change, typed while it went', true, null, false, null]);
        host.editing.set(false);
        await settle(fixture);
        expect(row.querySelector('textarea')).toBeNull();
        if (kind === 'deleted')
          expect([text(row.querySelector('.first')), row.querySelector('app-markdown')]).toEqual([
            "Piotr deleted Anna K.'s comment web",
            null,
          ]);
      },
    );

    it('gives focus to "⋯"', async () => {
      const { row, host } = await render(PIOTRS);
      host.entry().focusMore();
      expect(document.activeElement).toBe(row.querySelector('button.more'));
    });
  });
});
