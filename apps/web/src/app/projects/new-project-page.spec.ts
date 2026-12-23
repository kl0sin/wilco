import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../toasts/toast.service';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import type { Me } from '@wilco/contracts';
import { NewProjectPage } from './new-project-page';

async function render(
  reply: Reply | readonly Reply[] = {
    status: 201,
    body: {
      id: '019aa0c0-0000-7000-8000-000000000100',
      key: 'FLT',
      name: 'Fleet',
      description: null,
      visibility: 'organisation',
      kind: 'delivery',
      archivedAt: null,
      sprints: true,
    },
  },
  me: Me = ANNA,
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
      {
        provide: SessionClient,
        useValue: { me: () => Promise.resolve(me), signOut: () => Promise.resolve(true) },
      },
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
  return { fixture, el, field, type, submit, said, posts, navigate };
}

const KEY_HINT = '2 to 10 capital letters and digits, starting with a letter.';

describe('NewProjectPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('tells a Member that only Owners and Admins create projects, with the way back and no form', async () => {
    const { el } = await render(undefined, PIOTR);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('New project');
    expect(el.querySelector('.wl-lead')?.textContent?.trim()).toBe(
      'Only Owners and Admins create projects.',
    );
    expect([...el.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual(['/']);
    expect(el.querySelector('form')).toBeNull();
  });
  it('draws no refusal for an Owner whose session goes on the way out (sign-out, a lapsed session)', async () => {
    const { fixture, el } = await render();
    await TestBed.inject(SessionStore).signOut();
    await fixture.whenStable();
    expect(el.textContent).not.toContain('Only Owners and Admins create projects.');
  });
  it('heads the page as drawn, with the way back to the list and Cancel', async () => {
    const { el } = await render();
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('New project');
    expect(el.querySelector('app-page-header .wl-lead')?.textContent?.trim()).toBe(
      'Pick a template, name the project and choose the key that starts every issue.',
    );
    const links = [...el.querySelectorAll('a')].map((link) => [
      link.textContent?.trim(),
      link.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['All projects', '/'],
      ['Cancel', '/'],
    ]);
  });
  it('names each template by its title and describes it by its statuses and words, sprints or none with them', async () => {
    const { el } = await render();
    const radios = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].slice(0, 3);
    const text = (ids: string | null) =>
      (ids ?? '')
        .split(' ')
        .map((id) => el.querySelector(`[id="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim())
        .join(' ');
    expect(radios.map((radio) => text(radio.getAttribute('aria-labelledby')))).toEqual([
      'Software team',
      'Simple',
      'Ideas',
    ]);
    expect(text(radios[1]?.getAttribute('aria-describedby') ?? null)).toBe(
      'To do In progress Done Tasks only. Any move is allowed. No sprints: one backlog, one board.',
    );
    expect(text(radios[0]?.getAttribute('aria-describedby') ?? null)).toMatch(
      /review and QA\. Sprints on the backlog and the board\.$/,
    );
    expect(text(radios[2]?.getAttribute('aria-describedby') ?? null)).not.toMatch(/sprint/i);
    expect(el.querySelector('fieldset legend')?.textContent?.trim()).toBe('Template');
  });
  it('offers no Ideas template while the organisation has its Ideas board, archived or not (ideas design, "One per organisation")', async () => {
    for (const archived of [false, true]) {
      const { el } = await render(undefined, {
        ...ANNA,
        ideasBoard: { key: 'IDEA', onBoard: true, archived },
      });
      const headings = [...el.querySelectorAll('app-radio-tiles')][0]!.querySelectorAll(
        'input[type="radio"]',
      );
      expect(
        [...headings].map((radio) =>
          el.querySelector(`[id="${radio.getAttribute('aria-labelledby')}"]`)?.textContent?.trim(),
        ),
      ).toEqual(['Software team', 'Simple']);
      TestBed.resetTestingModule();
    }
  });
  // Review I6: whoever makes the board here is not offered its card again until a reload.
  it('reads the session again once the Ideas board is made here, so the next New project offers no Ideas card', async () => {
    const { el, fixture, type, submit, posts } = await render();
    vi.spyOn(TestBed.inject(SessionClient), 'me').mockResolvedValue({
      ...ANNA,
      ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
    });
    await type('name', 'Ideas');
    const ideas = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
      (radio) => radio.value === 'ideas',
    )!;
    ideas.click();
    await fixture.whenStable();
    await submit();
    expect(posts().map((call) => (call.body as { template: string }).template)).toEqual(['ideas']);
    expect(
      [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
        .map((radio) => radio.value)
        .slice(0, 3),
    ).toEqual(['software', 'simple', expect.stringMatching(/^organisation/)]);
  });
  it('tells in the aside what the chosen template brings', async () => {
    const { el } = await render();
    const aside = () =>
      [...(el.querySelector('aside')?.querySelectorAll('h2, li') ?? [])].map((node) =>
        node.textContent?.trim(),
      );
    expect(aside()).toEqual([
      'With the Software team template',
      'Task',
      'Bug',
      'Epic',
      'Who sees it',
      'Next',
    ]);
    el.querySelector<HTMLInputElement>('input[value="simple"]')?.click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(aside()).toEqual(['With the Simple template', 'Task', 'Who sees it', 'Next']);
  });
  // A new project lands on the issue list's empty stage, "Start with the first issue", with New issue and C (empty states, 2026-12-04): the quick-add field the hint once named is gone.
  it('says in the aside where a new project lands and how its first issue is added', async () => {
    const { el } = await render();
    const next = [...(el.querySelector('aside')?.querySelectorAll('section') ?? [])]
      .find((section) => section.querySelector('h2')?.textContent?.trim() === 'Next')
      ?.querySelector('p')
      ?.textContent?.replace(/\s+/g, ' ')
      .trim();
    expect(next).toBe('You land on its empty issue list. New issue, or C, adds the first one.');
  });
  it('says in the aside who sees the project, following the choice', async () => {
    const { el } = await render();
    const whoSeesIt = () =>
      [...(el.querySelector('aside')?.querySelectorAll('section') ?? [])]
        .find((section) => section.querySelector('h2')?.textContent?.trim() === 'Who sees it')
        ?.querySelector('p')
        ?.textContent?.trim();
    expect(whoSeesIt()).toBe('Everyone who signs in can see it and add issues.');
    el.querySelector<HTMLInputElement>('input[value="private"]')?.click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(whoSeesIt()).toBe(
      'Visible to its members and to organisation Owners and Admins. You become its first member, as its Admin, and add others on its Members page.',
    );
    el.querySelector<HTMLInputElement>('input[value="organisation"]')?.click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(whoSeesIt()).toBe('Everyone who signs in can see it and add issues.');
    el.querySelector<HTMLInputElement>('input[value="ideas"]')?.click();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(whoSeesIt()).toBe(
      'Everyone in the organisation reads it; only its members change it. You become its first member, as its Admin, and add others on its Members page.',
    );
  });
  it('shows what the issues will be called once the key is one, in one polite region', async () => {
    const { el, type } = await render();
    const region = () => el.querySelector('[aria-live="polite"]');
    expect(region()?.textContent?.replace(/\s+/g, ' ').trim()).toBe('');
    await type('name', 'Fleet');
    expect(region()?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Your issues will be called FLT-1 FLT-2 FLT-3 …',
    );
    await type('key', 'F');
    expect(region()?.textContent?.replace(/\s+/g, ' ').trim()).toBe('');
  });
  it('sends a description when there is one, and none when it is blank', async () => {
    const { field, type, submit, posts, said } = await render();
    expect([field('description').maxLength, said('description')]).toEqual([
      200,
      'One sentence, shown under the name on the project list. Up to 200 characters.',
    ]);
    await type('name', 'Fleet');
    await type('description', '   ');
    await submit();
    await type('description', ' Field crew app and offline sync ');
    await submit();
    expect(posts().map((call) => call.body)).toEqual([
      { key: 'FLT', name: 'Fleet', template: 'software', visibility: 'organisation' },
      {
        key: 'FLT',
        name: 'Fleet',
        template: 'software',
        description: 'Field crew app and offline sync',
        visibility: 'organisation',
      },
    ]);
  });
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
      ['ideas', false],
      ['organisation', true],
      ['private', false],
    ]);
    await submit();
    expect(posts()).toEqual([
      {
        method: 'POST',
        path: '/projects',
        body: { key: 'FLT', name: 'Fleet', template: 'software', visibility: 'organisation' },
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
      `${KEY_HINT} This is not a key yet.`,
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
      `${KEY_HINT} This key is already used by another project.`,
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
      'Only Owners and Admins create projects.',
    ],
    [
      {
        status: 409,
        body: {
          statusCode: 409,
          code: 'ideas_board_exists',
          message: 'This organisation already has an Ideas board.',
        },
      },
      'The organisation already has its Ideas board. Pick another template.',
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
    // Not a live region: the focused field's description is how the error is heard. The key preview is the page's one live region.
    expect(
      [...el.querySelectorAll('[aria-live]')].map((region) => region.textContent),
    ).not.toContain(expect.stringContaining('not a key yet'));
    expect(el.querySelectorAll('[aria-live]')).toHaveLength(1);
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
    await type('name', 'Fleet');
    await type('key', 'f');
    field('key').focus();
    await submit();
    await vi.waitFor(() =>
      expect([
        document.activeElement,
        document.getElementById('wl-announcer')?.textContent,
      ]).toEqual([field('key'), 'This is not a key yet.']),
    );
  });
  it('drops an error as soon as the field it is about is edited', async () => {
    const { type, submit, said } = await render();
    await submit();
    expect([said('name'), said('key')]).toEqual([
      'Give the project a name of up to 100 characters.',
      `${KEY_HINT} This is not a key yet.`,
    ]);
    await type('name', 'Fleet');
    expect([said('name'), said('key')]).toEqual(['', KEY_HINT]);
    await submit();
    await type('key', 'x');
    await submit();
    expect(said('key')).toBe(`${KEY_HINT} This is not a key yet.`);
    await type('key', 'xy');
    expect(said('key')).toBe(KEY_HINT);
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
  it('takes the failure toast away as soon as the next try starts', async () => {
    const { el, type, submit } = await render(['offline', 'offline']);
    await type('name', 'Fleet');
    await submit();
    const toasts = TestBed.inject(ToastService);
    expect(toasts.message()).toBe('The project could not be created. Try again.');
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    TestBed.inject(ApplicationRef).tick();
    expect([el.querySelector('form')?.getAttribute('aria-busy'), toasts.message()]).toEqual([
      'true',
      null,
    ]);
    await submit();
    expect(toasts.message()).toBe('The project could not be created. Try again.');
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
          visibility: 'organisation',
          kind: 'delivery',
          archivedAt: null,
          sprints: true,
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
