import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AttachmentsStore, type FileTarget } from '../attachments/attachments.store';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { fakeClock } from '../ui/atoms/testing';
import { CommentForm } from './comment-form';
import { DESCRIPTION_EDITOR } from './description-field';

@Component({
  imports: [CommentForm],
  template: `<app-comment-form
    [(value)]="value"
    [label]="'Comment'"
    [action]="'Comment'"
    [busyLabel]="'Sending the comment…'"
    [busy]="busy()"
    [restored]="restored()"
    [status]="status()"
    [readOnly]="readOnly()"
    [target]="target()"
    (act)="acts = acts + 1"
    (cancelled)="cancels = cancels + 1"
    (escaped)="escapes = escapes + 1"
  />`,
})
class Host {
  readonly value = signal('');
  readonly busy = signal(false);
  readonly restored = signal(false);
  readonly status = signal<string | null>(null);
  readonly readOnly = signal(false);
  readonly target = signal<FileTarget | null>(null);
  readonly form = viewChild.required(CommentForm);
  acts = 0;
  cancels = 0;
  escapes = 0;
}

/** The editor's loader never answers: the plain text area takes the typing, as while the chunk loads. */
async function render(
  value = '',
  set: Partial<Record<'busy' | 'restored' | 'readOnly', boolean>> = {},
) {
  TestBed.configureTestingModule({
    providers: [{ provide: DESCRIPTION_EDITOR, useValue: () => new Promise(() => undefined) }],
  });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  host.value.set(value);
  for (const [name, on] of Object.entries(set)) host[name as 'busy'].set(!!on);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const area = () => el.querySelector('textarea') as HTMLTextAreaElement;
  const words = (node: Element) =>
    [...node.childNodes]
      .filter((child) => child.nodeType === Node.TEXT_NODE)
      .map((child) => child.textContent)
      .join('')
      .trim();
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((node) => words(node) === name);
  const key = (init: KeyboardEventInit) =>
    area().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, host, el, area, button, key, settle };
}

describe('CommentForm', () => {
  it('is the description field in the comment look over the editor foot, named by its label', async () => {
    const { el, button } = await render('Checked on the night shift');
    const field = el.querySelector('app-description-field');
    expect([
      field?.classList.contains('look-comment'),
      el.querySelector('textarea')?.getAttribute('aria-label'),
      el.querySelector('textarea')?.getAttribute('placeholder'),
      !!el.querySelector('app-editor-foot'),
      !!button('Cancel'),
      button('Comment')?.getAttribute('aria-keyshortcuts'),
    ]).toEqual([
      true,
      'Comment',
      'Write a comment',
      true,
      true,
      expect.stringMatching(/^(Meta|Control)\+Enter$/),
    ]);
  });

  it('counts from 45,000', async () => {
    const { el, host, settle } = await render('x'.repeat(44_999));
    expect(el.querySelector('.count')).toBeNull();
    host.value.set('x'.repeat(45_000));
    await settle();
    expect(el.querySelector('.count')?.textContent?.trim()).toBe('45,000 / 50,000');
  });

  it.each([
    ['blank', ' \n\t '],
    ['over the limit', 'x'.repeat(50_001)],
  ])('takes the action away while %s', async (_, value) => {
    const { host, button, key } = await render(value);
    button('Comment')?.click();
    key({ key: 'Enter', ctrlKey: true });
    expect([button('Comment')?.getAttribute('aria-disabled'), host.acts]).toEqual(['true', 0]);
  });

  it('acts once on Ctrl or ⌘ and Enter, and once on the button', async () => {
    const { host, button, key } = await render('Moved it up: it blocks the Depot floor rollout.');
    key({ key: 'Enter', ctrlKey: true });
    expect(host.acts).toBe(1);
    key({ key: 'Enter', metaKey: true });
    button('Comment')?.click();
    expect(host.acts).toBe(3);
  });

  it('waits for a file still uploading into the comment before it acts, saying "Uploading…" in the foot', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), AttachmentsStore] });
    const { el, host, button, settle } = await render('Sizes attached.');
    const files = TestBed.inject(AttachmentsStore);
    let land!: (stored: null) => void;
    files.uploads.set([
      {
        id: '019ad2c0-0000-7000-8000-000000000042',
        name: 'sizes.csv',
        look: 'file',
        size: 10,
        target: 'comment',
        preview: null,
        progress: signal(0.5),
        kept: signal(false),
        said: signal<string | null>(null),
        done: new Promise((resolve) => (land = resolve)),
      },
    ]);
    host.target.set('comment');
    await settle();
    button('Comment')?.click();
    await settle();
    const foot = () => el.querySelector('app-editor-foot')?.textContent ?? '';
    expect([host.acts, foot()]).toEqual([0, expect.stringContaining('Uploading…')]);
    land(null);
    await files.settled('comment');
    files.uploads.set([]);
    await settle();
    expect([host.acts, foot()]).toEqual([1, expect.not.stringContaining('Uploading…')]);
  });

  it('does not act while busy', async () => {
    const { host, button, key } = await render('Sent already', { busy: true });
    key({ key: 'Enter', ctrlKey: true });
    button('Comment')?.click();
    expect([host.acts, button('Comment')?.getAttribute('aria-busy')]).toEqual([0, 'true']);
  });

  it('says once why Ctrl or ⌘ and Enter sends nothing over the limit', async () => {
    const { fixture, key, host } = await render('x'.repeat(50_001));
    const region = () => document.getElementById('wl-announcer');
    const said: string[] = [];
    const elapse = fakeClock(fixture);
    key({ key: 'Enter', ctrlKey: true });
    await elapse(ANNOUNCE_DELAY_MS);
    const observer = new MutationObserver(() => said.push(region()?.textContent ?? ''));
    expect(region()?.textContent).toBe('Not sent: a comment has at most 50,000 characters.');
    observer.observe(region() as HTMLElement, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    await elapse(ANNOUNCE_DELAY_MS);
    observer.disconnect();
    expect([said.filter(Boolean), host.acts]).toEqual([[], 0]);
  });

  it('Escape asks to keep the draft and Cancel to throw it away', async () => {
    const { host, key, button } = await render('Half a thought');
    key({ key: 'Escape' });
    expect([host.escapes, host.cancels, host.acts]).toEqual([1, 0, 0]);
    button('Cancel')?.click();
    expect([host.escapes, host.cancels, host.acts]).toEqual([1, 1, 0]);
  });

  it('read-only shows Close only and keeps the text there to select', async () => {
    const { host, area, button, key, el } = await render('Typed before the role went', {
      readOnly: true,
    });
    key({ key: 'Enter', ctrlKey: true });
    button('Close')?.click();
    expect([
      area().readOnly,
      area().value,
      button('Cancel'),
      button('Comment'),
      host.cancels,
      host.acts,
      el.querySelectorAll('button').length,
    ]).toEqual([true, 'Typed before the role went', undefined, undefined, 1, 0, 1]);
  });

  it('says a restored draft beside the actions, and once aloud', async () => {
    const { el } = await render('Left here', { restored: true });
    await vi.waitFor(() =>
      expect([
        el.querySelector('.restored')?.textContent?.trim(),
        document.getElementById('wl-announcer')?.textContent,
      ]).toEqual(['Restored what you were writing.', 'Restored what you were writing.']),
    );
  });

  it('shows a refusal in the status line', async () => {
    const { el, host, settle } = await render('Too much');
    host.status.set('Too large to send. Shorten the text and try again.');
    await settle();
    expect(el.querySelector('.status')?.textContent?.trim()).toBe(
      'Too large to send. Shorten the text and try again.',
    );
  });

  it('passes what is typed out, and puts the caret at the end on focusEnd', async () => {
    const { host, area } = await render('Found it.');
    area().value = 'Found it. The export reads the depot zone.';
    area().dispatchEvent(new Event('input'));
    expect(host.value()).toBe('Found it. The export reads the depot zone.');
    host.form().focusEnd();
    expect([document.activeElement === area(), area().selectionStart, area().selectionEnd]).toEqual(
      [true, area().value.length, area().value.length],
    );
  });

  it('takes no typing while busy, so nothing typed after the send is lost, and keeps its foot (Cancel stays, no Close)', async () => {
    const { area, button, host, settle } = await render('First part.', { busy: true });
    expect([area().readOnly, !!button('Cancel'), !!button('Close')]).toEqual([true, true, false]);
    host.busy.set(false);
    await settle();
    expect(area().readOnly).toBe(false);
  });
});
