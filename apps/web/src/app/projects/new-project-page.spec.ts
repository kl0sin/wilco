import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { ToastService } from '../parts/toast.service';
import { SessionClient } from '../session/session.client';
import { ANNA } from '../session/testing';
import { NewProjectPage } from './new-project-page';

async function render(
  reply: Reply = {
    status: 201,
    body: { id: '019aa0c0-0000-7000-8000-000000000100', key: 'FLT', name: 'Fleet' },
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
  const said = (name: string) =>
    el.querySelector(`#${field(name).getAttribute('aria-describedby')}`)?.textContent?.trim();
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
