import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ViewsStore } from './views.store';

const maja = { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null };
const BUGS = {
  id: '019aa0c0-0000-7000-8000-000000000201',
  page: 'board' as const,
  name: 'Customer bugs',
  query: 'type=Bug',
  position: 0,
  version: 3,
  createdBy: maja,
  updatedBy: maja,
  updatedAt: '2026-11-27T09:00:00.000Z',
};

async function store(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer({
    'GET /projects/FLT/views': { status: 200, body: [BUGS] },
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  return { views: TestBed.inject(ViewsStore), toasts: TestBed.inject(ToastService), server };
}

describe('ViewsStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads a project’s views once per person and project, and again after each act', async () => {
    const { views, server } = await store({
      'PATCH /projects/FLT/views/019aa0c0-0000-7000-8000-000000000201': {
        status: 200,
        body: { ...BUGS, name: 'Bugs', version: 4 },
      },
    });
    expect(views.views('FLT')).toBeNull();
    await views.ensure('FLT');
    await views.ensure('FLT');
    expect(views.views('FLT')?.map((view) => view.name)).toEqual(['Customer bugs']);
    await views.change('FLT', BUGS, { name: 'Bugs' });
    const reads = server.calls.filter((call) => call.method === 'GET').length;
    expect(reads).toBe(2);
    expect(server.calls.find((call) => call.method === 'PATCH')?.body).toEqual({
      version: 3,
      name: 'Bugs',
    });
  });

  it('says a list it could not read as failed, not empty, and reads it again on the next ask', async () => {
    const { views } = await store({
      'GET /projects/FLT/views': [
        { status: 500, body: { statusCode: 500, code: 'internal', message: 'Down' } },
        { status: 200, body: [BUGS] },
      ],
    });
    await views.ensure('FLT');
    expect([views.views('FLT'), views.failed('FLT')]).toEqual([null, true]);
    await views.ensure('FLT');
    expect([views.views('FLT')?.length, views.failed('FLT')]).toEqual([1, false]);
  });

  it('removes for everyone with Undo, which puts back the same view at the removal’s version', async () => {
    const { views, toasts, server } = await store({
      'DELETE /projects/FLT/views/019aa0c0-0000-7000-8000-000000000201?version=3': {
        status: 200,
        body: { ...BUGS, version: 4 },
      },
      'POST /projects/FLT/views/019aa0c0-0000-7000-8000-000000000201/restore': {
        status: 409,
        body: { statusCode: 409, code: 'view_name_taken', message: 'Taken' },
      },
    });
    await views.remove('FLT', 'Fleet', BUGS);
    expect([toasts.current()?.text, toasts.current()?.action?.label]).toEqual([
      'Removed Customer bugs for everyone.',
      'Undo',
    ]);
    toasts.current()?.action?.run();
    await vi.waitFor(() =>
      expect(toasts.current()?.text).toBe(
        'Customer bugs was not put back: Fleet has a view by that name already.',
      ),
    );
    expect(server.calls.find((call) => call.path.endsWith('/restore'))?.body).toEqual({
      version: 4,
    });
  });

  it('says a removal someone else made first in words, never "saved", and reads the list again', async () => {
    const { views, toasts, server } = await store({
      'DELETE /projects/FLT/views/019aa0c0-0000-7000-8000-000000000201?version=3': {
        status: 404,
        body: { statusCode: 404, code: 'view_not_found', message: 'Gone' },
      },
    });
    expect(await views.remove('FLT', 'Fleet', BUGS)).toBe(false);
    expect(toasts.current()?.text).toBe('This view was removed.');
    expect(server.calls.filter((call) => call.method === 'GET')).toHaveLength(1);
  });
});
