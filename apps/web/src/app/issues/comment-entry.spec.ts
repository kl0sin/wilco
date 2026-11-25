import { Clipboard } from '@angular/cdk/clipboard';
import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Comment } from '@wilco/contracts';
import { CommentEntry } from './comment-entry';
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
      (copied)="copied.push($event)"
      (follow)="followed.push($event)"
    ></li>
  </ol>`,
})
class Host {
  readonly comment = signal(comment());
  readonly link = LINK;
  readonly copied: boolean[] = [];
  readonly followed: string[] = [];
}

async function render(shown: Comment, copies = true) {
  TestBed.resetTestingModule();
  const copy = vi.fn(() => copies);
  TestBed.configureTestingModule({
    providers: [
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      { provide: Clipboard, useValue: { copy } },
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
  it('is the li itself, named by the comment id and focusable from script only', async () => {
    const { row } = await render(comment());
    expect([
      row.parentElement?.tagName,
      row.id,
      row.getAttribute('tabindex'),
      row.querySelector('li[appCommentEntry]'),
    ]).toEqual(['OL', `comment-${ID}`, '-1', null]);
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
});
