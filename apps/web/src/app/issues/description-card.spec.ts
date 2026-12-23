import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AttachmentsStore } from '../attachments/attachments.store';
import { DescriptionCard } from './description-card';
import { ID_PREFIX } from './id-prefix';

const SOURCE = '# Steps\n\nSign in on a tablet.';

async function render(
  inputs: {
    description?: string;
    canEdit?: boolean;
    editing?: boolean;
    draft?: string;
    restored?: boolean;
    kept?: boolean;
    saving?: boolean;
    customer?: string | null;
  } = {},
) {
  const fixture = TestBed.createComponent(DescriptionCard);
  fixture.componentRef.setInput('description', SOURCE);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const spies = {
    edit: vi.fn(),
    typed: vi.fn(),
    save: vi.fn(),
    close: vi.fn(),
    escaped: vi.fn(),
    newLinked: vi.fn(),
  };
  fixture.componentInstance.edit.subscribe(spies.edit);
  fixture.componentInstance.typed.subscribe(spies.typed);
  fixture.componentInstance.save.subscribe(spies.save);
  fixture.componentInstance.closeEditor.subscribe(spies.close);
  fixture.componentInstance.escaped.subscribe(spies.escaped);
  fixture.componentInstance.newLinked.subscribe(spies.newLinked);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  // A key cap beside a button's words is hidden from screen readers (Edit E, Save ⌘↵): left out, as the name leaves it.
  const spoken = (node: Node): string =>
    node.nodeType === Node.TEXT_NODE
      ? (node.textContent ?? '')
      : (node as Element).getAttribute?.('aria-hidden') === 'true'
        ? ''
        : [...node.childNodes].map(spoken).join(' ');
  const text = (node: Element | null | undefined) =>
    node ? spoken(node).replace(/\s+/g, ' ').trim() : undefined;
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((node) => text(node) === name);
  return { fixture, el, text, button, ...spies };
}

describe('DescriptionCard', () => {
  it('shows the heading, the Markdown and Edit for a person who may edit', async () => {
    const { el, text, button, edit } = await render({ canEdit: true });
    button('Edit')?.click();
    expect([
      text(el.querySelector('h2')),
      text(el.querySelector('.prose h3')),
      el.querySelector('h1'),
      button('Edit')?.getAttribute('aria-label'),
      button('Edit')?.querySelector('app-icon')?.getAttribute('aria-hidden'),
      edit.mock.calls.length,
      el.querySelector('.card'),
      el.querySelector('section')?.classList.contains('wl-card'),
    ]).toEqual(['Description', 'Steps', null, 'Edit description', 'true', 1, null, true]);
    TestBed.resetTestingModule();
    const read = await render();
    expect([text(read.el.querySelector('.prose p')), read.button('Edit')]).toEqual([
      'Sign in on a tablet.',
      undefined,
    ]);
  });

  it('on a request, shows the customer’s words with no Edit and says why, Attach a file kept', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), AttachmentsStore] });
    const { el, text, button, edit, newLinked } = await render({
      canEdit: true,
      customer: 'Northwind Logistics',
    });
    expect([
      text(el.querySelector('.prose p')),
      button('Edit'),
      el.querySelector('app-key-cap'),
      text(el.querySelector('.locked')),
      !!button('Attach a file'),
    ]).toEqual([
      'Sign in on a tablet.',
      undefined,
      null,
      'The customer wrote this. Link a new issue for the team’s own work.',
      true,
    ]);
    // E opens nothing there.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    expect(edit).not.toHaveBeenCalled();
    // "Link a new issue" is a button for someone who may add issues (team review I5), words only for anyone else.
    const linkNew = button('Link a new issue')!;
    linkNew.click();
    expect(newLinked).toHaveBeenCalledWith(linkNew);
    TestBed.resetTestingModule();
    const reader = await render({ customer: 'Northwind Logistics' });
    expect([
      text(reader.el.querySelector('.locked')),
      reader.el.querySelector('.locked button'),
    ]).toEqual(['The customer wrote this. Link a new issue for the team’s own work.', null]);
    TestBed.resetTestingModule();
    expect((await render({ canEdit: true })).el.querySelector('.locked')).toBeNull();
  });

  it('draws a customer’s description by the outsider’s rules: no mention chip, single line breaks kept (review of the evening, I1)', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), AttachmentsStore] });
    const mention = 'Ask [@Anna K.](mention:user/019aa0c0-0000-7000-8000-000000000001)';
    const theirs = await render({ description: `Van 4\n${mention}`, customer: 'Northwind' });
    expect([
      theirs.el.querySelector('.prose .wl-mention'),
      !!theirs.el.querySelector('.prose br'),
    ]).toEqual([null, true]);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([]), AttachmentsStore] });
    const ours = await render({ description: `Van 4\n${mention}` });
    expect(ours.el.querySelector('.prose .wl-mention')).not.toBeNull();
  });

  it('says No description. when there is none, with Edit still there', async () => {
    const { el, text, button } = await render({ description: '', canEdit: true });
    expect([
      text(el.querySelector('p')),
      el.querySelector('p')?.classList.contains('none'),
      el.querySelector('.prose'),
      !!button('Edit'),
    ]).toEqual(['No description.', true, null, true]);
  });

  it('swaps to the editor with the draft and emits typed, save and close', async () => {
    const { el, button, typed, save, close } = await render({
      canEdit: true,
      editing: true,
      draft: 'Left here',
    });
    const area = el.querySelector('textarea[aria-label="Description"]') as HTMLTextAreaElement;
    area.value = 'Left here, and more';
    area.dispatchEvent(new Event('input'));
    button('Save')?.click();
    button('Cancel')?.click();
    expect([
      el.querySelector('.prose'),
      button('Edit'),
      area.getAttribute('maxlength'),
      typed.mock.calls,
      save.mock.calls.length,
      close.mock.calls.length,
    ]).toEqual([null, undefined, '50000', [['Left here, and more']], 1, 1]);
  });

  it('asks to keep the draft on Escape, and to throw it away on Cancel', async () => {
    const { el, close, escaped, button } = await render({
      canEdit: true,
      editing: true,
      draft: 'x',
    });
    el.querySelector('textarea')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect([escaped.mock.calls.length, close.mock.calls.length]).toEqual([1, 0]);
    button('Cancel')?.click();
    expect([escaped.mock.calls.length, close.mock.calls.length]).toEqual([1, 1]);
  });

  it('says "Draft kept" beside Edit as plain text with the clock, only while a kept draft waits and Edit is there', async () => {
    const { el, text, fixture } = await render({ canEdit: true, kept: true });
    const kept = el.querySelector('.head .kept');
    expect([
      text(kept),
      kept?.tagName,
      kept?.querySelector('app-icon')?.getAttribute('name'),
      kept?.nextElementSibling?.id,
      kept?.closest('button'),
    ]).toEqual(['Draft kept', 'SPAN', 'clock', 'description-edit', null]);
    fixture.componentRef.setInput('editing', true);
    await fixture.whenStable();
    expect(el.querySelector('.kept')).toBeNull();
    TestBed.resetTestingModule();
    const read = await render({ kept: true });
    expect(read.el.querySelector('.kept')).toBeNull();
    TestBed.resetTestingModule();
    const none = await render({ canEdit: true });
    expect(none.el.querySelector('.kept')).toBeNull();
  });

  it('says once, beside the actions, that a stored draft came back', async () => {
    const { el, text, fixture } = await render({
      canEdit: true,
      editing: true,
      draft: 'Left here',
      restored: true,
    });
    await vi.waitFor(() =>
      expect([
        text(el.querySelector('.actions .restored')),
        el.querySelector('.restored app-icon')?.getAttribute('aria-hidden'),
        document.getElementById('wl-announcer')?.textContent,
      ]).toEqual(['Restored what you were writing.', 'true', 'Restored what you were writing.']),
    );
    fixture.componentRef.setInput('restored', false);
    await fixture.whenStable();
    expect(el.querySelector('.restored')).toBeNull();
  });

  it('shows Save busy while the save is on its way, and sends nothing on another press', async () => {
    const { el, button, save, fixture } = await render({
      canEdit: true,
      editing: true,
      draft: 'Left here',
      saving: true,
    });
    button('Save')?.click();
    expect([button('Save')?.getAttribute('aria-busy'), save.mock.calls.length]).toEqual([
      'true',
      0,
    ]);
    fixture.componentRef.setInput('saving', false);
    await fixture.whenStable();
    button('Save')?.click();
    expect([button('Save')?.getAttribute('aria-busy') ?? null, save.mock.calls.length]).toEqual([
      null,
      1,
    ]);
    expect(el.querySelector('textarea')).not.toBeNull();
  });

  it('waits for a file still uploading into the text before it saves, saying "Uploading…" in the foot', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), AttachmentsStore] });
    const files = TestBed.inject(AttachmentsStore);
    let land!: (stored: null) => void;
    files.uploads.set([
      {
        id: '019ad2c0-0000-7000-8000-000000000041',
        name: 'bay-7-photo.jpg',
        look: 'image',
        size: 10,
        target: 'description',
        preview: null,
        progress: signal(0.5),
        kept: signal(false),
        said: signal<string | null>(null),
        done: new Promise((resolve) => (land = resolve)),
      },
    ]);
    const { el, text, button, save, fixture } = await render({
      canEdit: true,
      editing: true,
      draft: 'Pad moved.',
    });
    button('Save')?.click();
    await fixture.whenStable();
    expect([save.mock.calls.length, text(el.querySelector('app-editor-foot'))]).toEqual([
      0,
      expect.stringContaining('Uploading…'),
    ]);
    land(null);
    await files.settled('description');
    files.uploads.set([]);
    await fixture.whenStable();
    expect([save.mock.calls.length, text(el.querySelector('app-editor-foot'))]).toEqual([
      1,
      expect.not.stringContaining('Uploading…'),
    ]);
  });

  it('opens on E outside fields and dialogs, and names the shortcut on Edit', async () => {
    const { el, button, edit, fixture } = await render({ canEdit: true });
    const press = (target: EventTarget, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true, ...init }));
    const field = document.body.appendChild(document.createElement('input'));
    press(field);
    press(document.body, { ctrlKey: true });
    expect(edit.mock.calls.length).toBe(0);
    press(document.body);
    expect([edit.mock.calls.length, button('Edit')?.getAttribute('aria-keyshortcuts')]).toEqual([
      1,
      'E',
    ]);
    field.remove();
    fixture.componentRef.setInput('editing', true);
    await fixture.whenStable();
    press(document.body);
    expect([edit.mock.calls.length, el.querySelector('#description-edit')]).toEqual([1, null]);
  });

  it('saves with Ctrl or ⌘ and Enter in the text, and Save names the shortcut', async () => {
    const { el, button, save } = await render({ canEdit: true, editing: true, draft: 'x' });
    el.querySelector('textarea')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }),
    );
    el.querySelector('textarea')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }),
    );
    expect([save.mock.calls.length, button('Save')?.getAttribute('aria-keyshortcuts')]).toEqual([
      2,
      expect.stringMatching(/^(Meta|Control)\+Enter$/),
    ]);
  });

  it('counts in the last tenth before the limit, and takes Save away past it', async () => {
    const { el, button, save, fixture } = await render({
      canEdit: true,
      editing: true,
      draft: 'x'.repeat(44_999),
    });
    expect(el.querySelector('.count')).toBeNull();
    fixture.componentRef.setInput('draft', 'x'.repeat(45_000));
    await fixture.whenStable();
    expect(el.querySelector('.count')?.textContent?.trim()).toBe('45,000 / 50,000');
    fixture.componentRef.setInput('draft', 'x'.repeat(50_001));
    await fixture.whenStable();
    button('Save')?.click();
    el.querySelector('textarea')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }),
    );
    await vi.waitFor(() =>
      expect(document.getElementById('wl-announcer')?.textContent).toBe(
        'Not saved: a description has at most 50,000 characters.',
      ),
    );
    expect([
      el.querySelector('.count')?.classList.contains('over'),
      button('Save')?.getAttribute('aria-disabled'),
      save.mock.calls.length,
    ]).toEqual([true, 'true', 0]);
  });
});

// Issue preview plan, task 1b.3: Edit's id per instance, and E answering in its own holder only.
describe('DescriptionCard, in a preview', () => {
  const press = (target: EventTarget) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));

  it('names Edit description-edit on the page, and with the frame’s prefix in a preview', async () => {
    const page = await render({ canEdit: true });
    expect(page.button('Edit')?.id).toBe('description-edit');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: ID_PREFIX, useValue: signal('p4-') }],
    });
    const frame = await render({ canEdit: true });
    expect(frame.button('Edit')?.id).toBe('p4-description-edit');
  });

  it('answers E pressed on the page while it is on the page', async () => {
    const { edit } = await render({ canEdit: true });
    press(document.body);
    expect(edit).toHaveBeenCalledTimes(1);
  });

  it('in a frame, answers E pressed in that frame and stays silent for one pressed on the page under it', async () => {
    const { el, button, edit } = await render({ canEdit: true });
    el.setAttribute('data-key-holder', '');
    press(document.body);
    expect(edit).not.toHaveBeenCalled();
    const inside = el.querySelector('.prose') ?? button('Edit')!;
    press(inside);
    expect(edit).toHaveBeenCalledTimes(1);
  });
});
