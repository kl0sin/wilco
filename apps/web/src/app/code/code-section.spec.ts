import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { codeIssueSchema, codeProjectSchema, type CodeIssue } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { declared } from '../ui/atoms/testing';
import { NOW } from '../ui/format/now';
import { CodeSection } from './code-section';
import { branchState } from './code-words';
import {
  CODE_NOW,
  CODE_PROJECT,
  CODE_PROJECT_CREATED,
  CODE_PROJECT_NONE,
  CODE_PROJECT_SUSPENDED,
  DSP_221_CODE,
  DSP_224_CODE,
  DSP_228_CODE,
} from './testing';

async function render(code: CodeIssue, { copies = true, key = 'DSP-221' } = {}) {
  const copy = vi.fn<(text: string) => boolean>(() => copies);
  const show = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: Clipboard, useValue: { copy } },
      { provide: ToastService, useValue: { show } },
      { provide: SessionStore, useValue: {} },
      { provide: NOW, useValue: () => CODE_NOW },
    ],
  });
  const fixture = TestBed.createComponent(CodeSection);
  fixture.componentRef.setInput('code', code);
  fixture.componentRef.setInput('issueKey', key);
  fixture.componentRef.setInput('branchName', code.branchName);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const click = async (node: Element | null | undefined) => {
    (node as HTMLElement).click();
    await fixture.whenStable();
  };
  return { el, text, click, fixture, copy, show };
}

describe('code fixtures', () => {
  it('parse through the contracts, so a fixture can never stand for an answer the API cannot give', () => {
    for (const code of [DSP_221_CODE, DSP_224_CODE, DSP_228_CODE])
      expect(codeIssueSchema.safeParse(code).success).toBe(true);
    for (const project of [
      CODE_PROJECT,
      CODE_PROJECT_NONE,
      CODE_PROJECT_CREATED,
      CODE_PROJECT_SUSPENDED,
    ])
      expect(codeProjectSchema.safeParse(project).success).toBe(true);
  });
});

describe('branchState', () => {
  it('says the branch is deleted whatever became of its pull request, also without one', () => {
    expect([
      branchState({ number: 5, state: 'merged' }, true),
      branchState({ number: 5, state: 'closed' }, true),
      branchState(null, true),
      branchState({ number: 5, state: 'closed' }, false),
    ]).toEqual([
      `merged in #${5}, branch deleted`,
      `closed in #${5}, not merged, branch deleted`,
      'no pull request, branch deleted',
      `closed in #${5}, not merged`,
    ]);
  });
});

describe('CodeSection', () => {
  it('starts folded: one line with the toggle in the heading, the two counts and the newest state in words', async () => {
    const { el, text } = await render(DSP_221_CODE);
    const toggle = el.querySelector('h2 button.toggle');
    expect([
      text(toggle),
      toggle?.getAttribute('aria-expanded'),
      text(el.querySelector('.counts')),
      text(el.querySelector('.head .words')),
      el.querySelector<HTMLElement>('.body')?.hidden,
    ]).toEqual([
      'Code',
      'false',
      'Pull requests 2 · Commits 7',
      `#${133} opened 2 hours ago`,
      true,
    ]);
    expect(toggle?.getAttribute('aria-controls')).toBe(el.querySelector('.body')?.id);
  });

  it('says a part of the counts only when it is not zero, and the draft and closed words', async () => {
    const { el, text } = await render({
      ...DSP_228_CODE,
      counts: { pullRequests: 2, commits: 0 },
      branches: [],
    });
    expect(text(el.querySelector('.counts'))).toBe('Pull requests 2');
    expect(text(el.querySelector('.head .words'))).toBe(`#${137} draft, opened 2 hours ago`);
  });

  it('says no pull requests part when there are none, only the commits', async () => {
    const { el, text } = await render({
      ...DSP_221_CODE,
      counts: { pullRequests: 0, commits: 5 },
      pullRequests: [],
    });
    expect(text(el.querySelector('.counts'))).toBe('Commits 5');
  });

  it('unfolds at once: the pull requests with their state, branch → base and words, linked out', async () => {
    const { el, text, click } = await render(DSP_221_CODE);
    await click(el.querySelector('button.toggle'));
    expect(el.querySelector('button.toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector<HTMLElement>('.body')?.hidden).toBe(false);
    const rows = [...el.querySelectorAll('.prs li')];
    expect(rows.map((row) => text(row.querySelector('.title')))).toEqual([
      `#${133} Keep the pad centred after rotation`,
      `#${128} Fix offset on small screens`,
    ]);
    expect(rows.map((row) => text(row.querySelector('.line')))).toEqual([
      'feature/dsp-221-pad-rotation → main opened 2 hours ago · waiting for Tom R.’s review',
      'feature/dsp-221-signature-pad-off-centre → main merged Tue 14:02 by Jan S.',
    ]);
    expect(
      rows.map((row) => row.querySelector('app-code-glyph')?.getAttribute('aria-label')),
    ).toEqual(['Open', 'Merged']);
    const out = rows[0]!.querySelector('a.out');
    expect([
      out?.getAttribute('aria-label'),
      out?.getAttribute('href'),
      out?.getAttribute('rel'),
    ]).toEqual([
      `Open #${133} on GitHub`,
      'https://github.com/dispatch-team/dispatch-web/pull/133',
      'noopener noreferrer',
    ]);
    // Nothing animates height: the body only fades in.
    expect(declared(el.querySelector('.body')!, 'animation')).toContain('wl-fade-in');
    expect(declared(el.querySelector('.body')!, 'transition')).toBe('');
  });

  it('groups the branches by repository, each a fold of its commits, and lists the direct commits', async () => {
    const { el, text, click } = await render(DSP_221_CODE);
    await click(el.querySelector('button.toggle'));
    expect([...el.querySelectorAll('.repo')].map((p) => text(p))).toEqual([
      'dispatch-web',
      'dispatch-api',
      'Direct commits pushed to main in dispatch-web',
    ]);
    expect([...el.querySelectorAll('.branch-state')].map((p) => text(p))).toEqual([
      `open in #${133} · last commit 09:31`,
      `merged in #${128}, branch deleted · last commit Tue 13:20`,
      'no pull request · last commit Tue 10:15',
    ]);
    const folds = [...el.querySelectorAll<HTMLButtonElement>('button.fold')];
    expect(folds.map((fold) => fold.getAttribute('aria-expanded'))).toEqual([
      'false',
      'false',
      'false',
    ]);
    await click(folds[0]);
    const rows = el.querySelector(`#${folds[0]!.getAttribute('aria-controls')}`) as HTMLElement;
    expect(rows.hidden).toBe(false);
    expect([...rows.querySelectorAll('li')].map((li) => text(li))).toEqual([
      '0c4b8d9 Keep the stroke under the pen after rotation Anna K. 09:31',
      'e5f0a17 Re-measure the pad on rotation Anna K. 09:12',
    ]);
    // A key in a commit line is plain text, never a link.
    const direct = el.querySelector('.rows.direct');
    expect(text(direct)).toContain('Fix the hint under the pad (DSP-221, DPF-41)');
    expect(direct?.querySelector('a')).toBeNull();
  });

  it('opens every fold with Show all commits, which then reads Fold all commits', async () => {
    const { el, text, click } = await render(DSP_221_CODE);
    await click(el.querySelector('button.toggle'));
    const all = el.querySelector('button.all');
    expect(text(all)).toBe('Show all commits');
    await click(all);
    expect(
      [...el.querySelectorAll('button.fold')].every(
        (f) => f.getAttribute('aria-expanded') === 'true',
      ),
    ).toBe(true);
    expect(text(all)).toBe('Fold all commits');
    await click(all);
    expect(
      [...el.querySelectorAll('button.fold')].some(
        (f) => f.getAttribute('aria-expanded') === 'true',
      ),
    ).toBe(false);
  });

  it('starts folded again on another issue', async () => {
    const { el, click, fixture } = await render(DSP_221_CODE);
    await click(el.querySelector('button.toggle'));
    fixture.componentRef.setInput('issueKey', 'DSP-228');
    fixture.componentRef.setInput('code', DSP_228_CODE);
    await fixture.whenStable();
    expect(el.querySelector('button.toggle')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('with no code says so on one line, with Copy branch name, the name only in the toast', async () => {
    const { el, text, click, copy, show } = await render(DSP_224_CODE, { key: 'DSP-224' });
    expect(text(el.querySelector('.head'))).toBe('Code No code yet. Copy branch name');
    expect(el.querySelector('button.toggle, .chevron, .counts')).toBeNull();
    expect(el.textContent).not.toContain('feature/');
    await click(el.querySelector('button.copy'));
    expect(copy.mock.calls).toEqual([['feature/dsp-224-keep-the-map-tiles']]);
    expect(show.mock.calls).toEqual([
      [
        'Copied the branch name',
        'done',
        undefined,
        undefined,
        'feature/dsp-224-keep-the-map-tiles',
      ],
    ]);
  });

  it('says when the copy did not work, with the name to copy by hand', async () => {
    const { el, click, show } = await render(DSP_224_CODE, { copies: false });
    await click(el.querySelector('button.copy'));
    expect(show.mock.calls[0]?.slice(1)).toEqual([
      'failure',
      undefined,
      undefined,
      'feature/dsp-224-keep-the-map-tiles',
    ]);
  });
});
