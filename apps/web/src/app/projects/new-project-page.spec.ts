import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../toasts/toast.service';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { NewProjectPage } from './new-project-page';

async function render(
  reply: Reply | readonly Reply[] = {
    status: 201,
    body: {
      id: '019aa0c0-0000-7000-8000-000000000100',
      key: 'FLT',
      name: 'Fleet',
      description: null,
    },
  },
) {
  const server = fakeServer({
    'POST /projects': reply,
    'GET /projects': { status: 200, body: [] },
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  // A 403 makes ApiClient refresh the session: the stub answers it without a request.
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(NewProjectPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = (name: string) =>
    el.querySelector<HTMLInputElement>(`input[name="${name}"]`) as HTMLInputElement;
  const type = async (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const submit = async () => {
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  /** What the field's description says (its hint and its error, each element it points at), or nothing. */
  const said = (name: string) =>
    (field(name).getAttribute('aria-describedby')?.split(' ') ?? [])
      .map((id) => el.querySelector(`#${id}`)?.textContent?.trim() ?? `missing ${id}`)
      .join(' ');
  const posts = () => server.calls.filter((call) => call.method === 'POST');
  return { el, field, type, submit, said, posts, navigate };
}

describe('NewProjectPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('suggests a key from the name until the key is edited', async () => {
    const { field, type } = await render();
    await type('name', 'Fleet');
    expect(field('key').value).toBe('FLT');
    await type('key', 'fleet');
    expect(field('key').value).toBe('FLEET');
    await type('name', 'Fleet operations');
    expect(field('key').value).toBe('FLEET');
  });
  it('creates the project from the template chosen and opens it', async () => {
    const { el, type, submit, posts, navigate } = await render();
    await type('name', 'Fleet');
    expect(
      [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((radio) => [
        radio.value,
        radio.checked,
      ]),
    ).toEqual([
      ['software', true],
      ['simple', false],
    ]);
    await submit();
    expect(posts()).toEqual([
      {
        method: 'POST',
        path: '/projects',
        body: { key: 'FLT', name: 'Fleet', template: 'software' },
      },
    ]);
    expect(navigate).toHaveBeenCalledWith('/projects/FLT');
  });
  it('checks the fields before sending anything', async () => {
    const { type, submit, said, posts } = await render();
    await type('name', ' ');
    await type('key', 'f');
    await submit();
    expect([said('key'), said('name'), posts()]).toEqual([
      'Use 2 to 10 capital letters and digits, starting with a letter.',
      'Give the project a name of up to 100 characters.',
      [],
    ]);
  });
  it.each([
    [
      {
        status: 409,
        body: {
          statusCode: 409,
          code: 'project_key_taken',
          message: 'This key is already used by another project.',
        },
      },
      'key',
      'This key is already used by another project.',
    ],
    [
      {
        status: 422,
        body: {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Some fields are not valid.',
          fields: { name: 'too_big' },
        },
      },
      'name',
      'Give the project a name of up to 100 characters.',
    ],
  ] as const)('puts the answer next to the field it is about', async (reply, name, sentence) => {
    const { type, submit, said, navigate } = await render(reply);
    await type('name', 'Fleet');
    await submit();
    expect(said(name)).toBe(sentence);
    expect(navigate).not.toHaveBeenCalled();
  });
  it.each([
    [
      {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
      },
      'Only Owners and Admins can create projects.',
    ],
    ['offline', 'The project could not be created. Try again.'],
  ] as const)('says in a toast what no field explains', async (reply, sentence) => {
    const { type, submit } = await render(reply);
    await type('name', 'Fleet');
    await submit();
    expect(TestBed.inject(ToastService).message()).toBe(sentence);
  });
});

describe('NewProjectPage, sending and saying', () => {
  afterEach(() => vi.restoreAllMocks());
  it('sends one create however often it is submitted while the first is on its way', async () => {
    const { el, type, submit, posts } = await render();
    await type('name', 'Fleet');
    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    form.dispatchEvent(new Event('submit'));
    await submit();
    expect(posts()).toHaveLength(1);
  });
  it('marks the form and its button busy while the create is on its way, and frees them after', async () => {
    const { el, type, submit } = await render();
    await type('name', 'Fleet');
    const form = el.querySelector('form') as HTMLFormElement;
    const button = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    form.dispatchEvent(new Event('submit'));
    TestBed.inject(ApplicationRef).tick();
    expect([
      form.getAttribute('aria-busy'),
      button.getAttribute('aria-busy'),
      button.disabled,
    ]).toEqual(['true', 'true', false]);
    await submit();
    expect([form.hasAttribute('aria-busy'), button.hasAttribute('aria-busy')]).toEqual([
      false,
      false,
    ]);
  });
  it('marks the fields, describes them with their errors and moves to the first one, which says it once', async () => {
    const { el, field, type, submit } = await render();
    expect(field('name').getAttribute('aria-invalid')).toBeNull();
    await type('key', 'f');
    await submit();
    expect([
      field('name').getAttribute('aria-invalid'),
      field('key').getAttribute('aria-invalid'),
      document.activeElement,
    ]).toEqual(['true', 'true', field('name')]);
    // Not a live region: the focused field's description is how the error is heard.
    expect(el.querySelectorAll('[aria-live]')).toHaveLength(0);
  });
  it('moves to the key when the server says it is taken', async () => {
    const { field, type, submit } = await render({
      status: 409,
      body: { statusCode: 409, code: 'project_key_taken', message: 'Taken.' },
    });
    await type('name', 'Fleet');
    await submit();
    expect([field('key').getAttribute('aria-invalid'), document.activeElement]).toEqual([
      'true',
      field('key'),
    ]);
  });
  it('says the error when the field it is about already has focus (Enter pressed in Key)', async () => {
    const { field, type, submit } = await render();
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();
    await type('name', 'Fleet');
    await type('key', 'f');
    field('key').focus();
    await submit();
    await vi.dynamicImportSettled();
    expect([document.activeElement, announce.mock.calls]).toEqual([
      field('key'),
      [['Use 2 to 10 capital letters and digits, starting with a letter.', 'polite']],
    ]);
  });
  it('drops an error as soon as the field it is about is edited', async () => {
    const { type, submit, said } = await render();
    await submit();
    expect([said('name'), said('key')]).toEqual([
      'Give the project a name of up to 100 characters.',
      'Use 2 to 10 capital letters and digits, starting with a letter.',
    ]);
    await type('name', 'Fleet');
    expect([said('name'), said('key')]).toEqual(['', '']);
    await submit();
    await type('key', 'x');
    await submit();
    expect(said('key')).toBe('Use 2 to 10 capital letters and digits, starting with a letter.');
    await type('key', 'xy');
    expect(said('key')).toBe('');
  });
  it('keeps the caret where it was when the key is upper-cased', async () => {
    const { field, type } = await render();
    await type('key', 'FLT');
    field('key').value = 'FLxT';
    field('key').setSelectionRange(3, 3);
    field('key').dispatchEvent(new Event('input'));
    expect([field('key').value, field('key').selectionStart, field('key').selectionEnd]).toEqual([
      'FLXT',
      3,
      3,
    ]);
  });
  it('takes the error away once a retry created the project', async () => {
    const { type, submit, navigate } = await render([
      'offline',
      {
        status: 201,
        body: {
          id: '019aa0c0-0000-7000-8000-000000000100',
          key: 'FLT',
          name: 'Fleet',
          description: null,
        },
      },
    ]);
    await type('name', 'Fleet');
    await submit();
    expect(TestBed.inject(ToastService).message()).toBe(
      'The project could not be created. Try again.',
    );
    await submit();
    expect([TestBed.inject(ToastService).message(), navigate.mock.calls]).toEqual([
      null,
      [['/projects/FLT']],
    ]);
  });
});
