import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PersonRef } from '@wilco/contracts';
import { CommentComposer, type ReplyTo } from './comment-composer';
import { DESCRIPTION_EDITOR } from './description-field';

const ANNA: PersonRef = {
  id: '019aa0c0-0000-7000-8000-000000000001',
  name: 'Anna K.',
  image: null,
};

@Component({
  imports: [CommentComposer],
  template: `<app-comment-composer
    [person]="person"
    [may]="may()"
    [projectName]="'Dispatch'"
    [open]="open()"
    [draft]="draft()"
    [sending]="sending()"
    [readOnly]="readOnly()"
    [rows]="rows()"
    [kept]="kept()"
    (opened)="events.push('opened')"
    (typed)="events.push('typed:' + $event)"
    (send)="events.push('send')"
    (cancelled)="events.push('cancelled')"
    (escaped)="events.push('escaped')"
  />`,
})
class Host {
  readonly person = ANNA;
  readonly may = signal<'write' | 'viewer' | 'archived'>('write');
  readonly open = signal(false);
  readonly draft = signal('');
  readonly sending = signal(false);
  readonly readOnly = signal(false);
  readonly rows = signal(true);
  readonly kept = signal(false);
  readonly composer = viewChild.required(CommentComposer);
  readonly events: string[] = [];
}

/** The editor's loader is a spy that never answers: the plain text area stays, and every call is counted. */
async function render() {
  const load = vi.fn(() => new Promise<never>(() => undefined));
  TestBed.configureTestingModule({ providers: [{ provide: DESCRIPTION_EDITOR, useValue: load }] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const el = fixture.nativeElement as HTMLElement;
  const composer = el.querySelector('app-comment-composer') as HTMLElement;
  const write = () => el.querySelector<HTMLButtonElement>('button.write');
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((node) => node.textContent?.trim().startsWith(name));
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  return { fixture, host, el, composer, write, button, settle, text, load };
}

describe('CommentComposer', () => {
  it('collapsed, is a "Write a comment" button beside the face, and mounts no editor', async () => {
    const { el, write, load, host } = await render();
    expect([
      write()?.textContent?.trim(),
      write()?.getAttribute('type'),
      !!el.querySelector('app-face'),
      el.querySelector('app-description-field'),
      load.mock.calls.length,
      host.events,
    ]).toEqual(['Write a comment', 'button', true, null, 0, []]);
  });

  it.each(['pointerenter', 'focus'])('starts the editor chunk on %s, once', async (event) => {
    const { write, load, el } = await render();
    write()?.dispatchEvent(new Event(event));
    write()?.dispatchEvent(new Event(event));
    expect([load.mock.calls.length, el.querySelector('app-description-field')]).toEqual([1, null]);
  });

  it('swallows a chunk that fails to load', async () => {
    const { write, load } = await render();
    load.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    write()?.dispatchEvent(new Event('focus'));
    await new Promise((resolve) => setTimeout(resolve));
    expect(load.mock.calls.length).toBe(1);
  });

  it('asks to open on a press (Enter and Space are a button press)', async () => {
    const { write, host } = await render();
    write()?.click();
    expect(host.events).toEqual(['opened']);
  });

  it('opened, holds the comment form with its words, and passes typing and Send out', async () => {
    const { host, el, settle, button } = await render();
    host.open.set(true);
    host.draft.set('Moved it up');
    await settle();
    const area = el.querySelector('textarea') as HTMLTextAreaElement;
    expect([
      el.querySelector('button.write'),
      el
        .querySelector('app-comment-form app-description-field')
        ?.classList.contains('look-comment'),
      area.getAttribute('aria-label'),
      area.getAttribute('placeholder'),
      area.value,
    ]).toEqual([null, true, 'Comment', 'Write a comment', 'Moved it up']);
    area.value = 'Moved it up: it blocks the rollout.';
    area.dispatchEvent(new Event('input'));
    button('Comment')?.click();
    button('Cancel')?.click();
    expect(host.events).toEqual(['typed:Moved it up: it blocks the rollout.', 'send', 'cancelled']);
  });

  it('passes Escape out as a keep, apart from Cancel', async () => {
    const { host, el, settle } = await render();
    host.open.set(true);
    host.draft.set('Moved it up');
    await settle();
    el.querySelector('textarea')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(host.events).toEqual(['escaped']);
  });

  it('says "Draft kept" at the closed field’s end, as plain text with the clock, in the button’s name', async () => {
    const { host, write, settle, text } = await render();
    expect(write()?.querySelector('.kept')).toBeNull();
    host.kept.set(true);
    await settle();
    const kept = write()?.querySelector('.kept');
    expect([
      text(write()),
      kept?.querySelector('app-icon')?.getAttribute('name'),
      kept?.previousElementSibling?.textContent?.trim(),
    ]).toEqual(['Write a comment Draft kept', 'clock', 'Write a comment']);
  });

  it('shows Comment busy while sending', async () => {
    const { host, settle, button } = await render();
    host.open.set(true);
    host.draft.set('On its way');
    host.sending.set(true);
    await settle();
    button('Comment')?.click();
    expect([button('Comment')?.getAttribute('aria-busy'), host.events]).toEqual(['true', []]);
  });

  it.each([
    ['viewer', 'You can read Dispatch. Members can comment.'],
    ['archived', 'Dispatch is archived. Its comments can be read, not changed.'],
  ] as const)(
    'for %s, shows the read-only line with the lock and nothing to press',
    async (may, line) => {
      const { host, el, settle, text, load } = await render();
      host.may.set(may);
      await settle();
      expect([
        text(el.querySelector('.read-only')),
        !!el.querySelector('.lock app-icon'),
        el.querySelector('button'),
        el.querySelector('app-face'),
        load.mock.calls.length,
      ]).toEqual([line, true, null, null, 0]);
    },
  );

  it.each(['viewer', 'archived'] as const)(
    'keeps an open form with its text, read-only with Close only, when the role turns %s; the line shows after Close',
    async (may) => {
      const { host, el, settle, button } = await render();
      host.open.set(true);
      host.draft.set('Typed before the role went');
      await settle();
      host.may.set(may);
      host.readOnly.set(true);
      await settle();
      const area = el.querySelector('textarea') as HTMLTextAreaElement;
      expect([
        area.value,
        area.readOnly,
        button('Cancel'),
        button('Comment'),
        !!button('Close'),
        el.querySelector('.read-only'),
      ]).toEqual(['Typed before the role went', true, undefined, undefined, true, null]);
      button('Close')?.click();
      expect(host.events).toEqual(['cancelled']);
      host.open.set(false);
      await settle();
      expect([el.querySelector('textarea'), !!el.querySelector('.read-only')]).toEqual([
        null,
        true,
      ]);
    },
  );

  it('draws the divider below it only while the list has a row', async () => {
    const { host, composer, settle } = await render();
    expect(composer.classList.contains('divided')).toBe(true);
    host.rows.set(false);
    await settle();
    expect(composer.classList.contains('divided')).toBe(false);
  });

  it('gives focus back to the collapsed button', async () => {
    const { host, write } = await render();
    host.composer().focusButton();
    expect(document.activeElement).toBe(write());
  });

  it('closed, is a field: a quiet fill behind the button, hidden from assistive tech, and one face that stays through opening', async () => {
    const { host, el, settle, composer } = await render();
    const face = el.querySelector('.face');
    const fill = el.querySelector('.field > .fill');
    expect([fill?.getAttribute('aria-hidden'), composer.classList.contains('open')]).toEqual([
      'true',
      false,
    ]);
    host.open.set(true);
    await settle();
    expect([
      el.querySelector('.face') === face,
      el.querySelector('.field > .fill') === fill,
      composer.classList.contains('open'),
      el.querySelectorAll('button.write, app-comment-form').length,
    ]).toEqual([true, true, true, 1]);
  });

  it('opens on a printed key and keeps it from the page’s shortcuts (E, C), so it is typed into the composer; Space, Enter and chords stay the button’s', async () => {
    const { write, host } = await render();
    const page = vi.fn();
    document.addEventListener('keydown', page);
    const press = (init: KeyboardEventInit) =>
      write()?.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
      );
    try {
      press({ key: 'e' });
      expect([host.events, page.mock.calls.length]).toEqual([['opened'], 0]);
      host.events.length = 0;
      press({ key: ' ' });
      press({ key: 'Enter' });
      press({ key: 'k', ctrlKey: true });
      press({ key: 'b', metaKey: true });
      expect([host.events, page.mock.calls.length]).toEqual([[], 4]);
    } finally {
      document.removeEventListener('keydown', page);
    }
  });

  it('takes no tool click that is the second click of a double click on the closed field', async () => {
    const { host, write, el, settle } = await render();
    write()?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1, clientX: 100, clientY: 20 }),
    );
    host.open.set(true);
    await settle();
    // The toolbar stands in for the one the editor's chunk brings.
    const toolbar = document.createElement('app-description-toolbar');
    const tool = toolbar.appendChild(document.createElement('button'));
    el.querySelector('app-description-field')?.append(toolbar);
    const pressed = vi.fn();
    tool.addEventListener('click', pressed);
    const click = (x: number) =>
      tool.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          detail: 2,
          clientX: x,
          clientY: 21,
        }),
      );
    click(103);
    expect(pressed).not.toHaveBeenCalled();
    click(140);
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('puts the caret in the opened form', async () => {
    const { host, settle, el } = await render();
    host.open.set(true);
    host.draft.set('Half');
    await settle();
    host.composer().focusForm();
    const area = el.querySelector('textarea') as HTMLTextAreaElement;
    expect([document.activeElement, area.selectionStart]).toEqual([area, 4]);
  });
});

@Component({
  imports: [CommentComposer],
  template: `<app-comment-composer
    [person]="person"
    [may]="'write'"
    [projectName]="'Dispatch'"
    [open]="open()"
    [draft]="''"
    [reply]="reply()"
    [mode]="mode()"
    [sending]="sending()"
    (modeChange)="mode.set($event)"
    (typed)="events.push('typed ' + mode() + ': ' + $event)"
    (send)="events.push('send')"
  />`,
})
class ReplyHost {
  readonly person = ANNA;
  readonly open = signal(true);
  readonly sending = signal(false);
  readonly mode = signal<'note' | 'reply'>('note');
  readonly reply = signal<ReplyTo>({
    first: 'Lena P.',
    people: 'Lena P. and Marek D.',
    company: 'Northwind Logistics',
  });
  readonly events: string[] = [];
}

describe('CommentComposer on a request (Customer Service plan, Task 7)', () => {
  it('writes an internal note by default; Reply to customer names who gets it, sends by its button only, and mentions nobody', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: DESCRIPTION_EDITOR, useValue: () => new Promise(() => undefined) }],
    });
    const fixture = TestBed.createComponent(ReplyHost);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
    const pressed = () =>
      [...el.querySelectorAll('.modes button')].map((b) => [
        text(b),
        b.getAttribute('aria-pressed'),
      ]);
    expect(pressed()).toEqual([
      ['Internal note', 'true'],
      ['Reply to customer', 'false'],
    ]);
    expect(el.querySelector('.to')).toBeNull();
    expect(text(el.querySelector('app-editor-foot'))).toContain('Only the team sees this');
    el.querySelectorAll<HTMLButtonElement>('.modes button')[1]!.click();
    await fixture.whenStable();
    expect(text(el.querySelector('.to'))).toBe(
      'Lena P. and Marek D. get it by email: they opened the request or wrote on it. Everyone at Northwind Logistics sees it in the portal.',
    );
    fixture.componentInstance.reply.set({
      first: 'Lena P.',
      people: 'Lena P.',
      one: true,
      company: 'Northwind Logistics',
    });
    await fixture.whenStable();
    expect(text(el.querySelector('.to'))).toBe(
      'Lena P. gets it by email: they opened the request or wrote on it. Everyone at Northwind Logistics sees it in the portal.',
    );
    // Nobody is mailed (the install sends no mail, CS D3 review): no one is named as getting it.
    fixture.componentInstance.reply.set({
      first: 'Lena P.',
      people: '',
      one: false,
      company: 'Northwind Logistics',
    });
    await fixture.whenStable();
    expect(text(el.querySelector('.to'))).toBe(
      'Everyone at Northwind Logistics sees it in the portal.',
    );
    fixture.componentInstance.reply.set({
      first: 'Lena P.',
      people: 'Lena P.',
      one: true,
      company: 'Northwind Logistics',
    });
    await fixture.whenStable();
    const send = [...el.querySelectorAll('app-editor-foot button')].at(-1)!;
    expect([
      text(send),
      send.getAttribute('aria-keyshortcuts'),
      send.getAttribute('data-variant') ?? send.className,
    ]).toEqual(expect.arrayContaining(['Send to Lena P.', null]));
    expect(text(el.querySelector('app-editor-foot'))).toContain('Mentions work in notes only.');
    const form = el.querySelector('app-description-field textarea') as HTMLTextAreaElement;
    form.value = 'It goes out on Thursday.';
    form.dispatchEvent(new Event('input'));
    form.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, ctrlKey: true, bubbles: true }),
    );
    await fixture.whenStable();
    expect(fixture.componentInstance.events).not.toContain('send');
  });

  it('mounts a form of its own per mode, named by it, takes nothing the other mode wrote, and holds the modes while sending (review B1, minor 2)', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: DESCRIPTION_EDITOR, useValue: () => new Promise(() => undefined) }],
    });
    const fixture = TestBed.createComponent(ReplyHost);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const field = () => el.querySelector('app-description-field textarea') as HTMLTextAreaElement;
    const note = field();
    expect(note.getAttribute('aria-label')).toBe('Internal note');
    note.value = 'A note for the team only';
    note.dispatchEvent(new Event('input'));
    el.querySelectorAll<HTMLButtonElement>('.modes button')[1]!.click();
    await fixture.whenStable();
    expect(field()).not.toBe(note);
    expect([field().getAttribute('aria-label'), field().value]).toEqual(['Reply to customer', '']);
    expect(fixture.componentInstance.events).toEqual(['typed note: A note for the team only']);
    fixture.componentInstance.sending.set(true);
    await fixture.whenStable();
    expect(
      [...el.querySelectorAll<HTMLButtonElement>('.modes button')].map((b) => b.disabled),
    ).toEqual([true, true]);
  });
});
