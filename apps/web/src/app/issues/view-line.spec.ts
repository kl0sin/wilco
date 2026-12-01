import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { ProjectView } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ViewLine, sameView, type OpenView } from './view-line';

const maja = { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null };
const BUGS: ProjectView = {
  id: '019aa0c0-0000-7000-8000-000000000201',
  page: 'board',
  name: 'Customer bugs',
  query: 'type=Bug&label=customer',
  position: 0,
  version: 1,
  createdBy: maja,
  updatedBy: maja,
  updatedAt: '2026-11-27T09:00:00.000Z',
};

@Component({
  imports: [ViewLine],
  template: `<main>
    <h1 i18n>Board</h1>
    <p>
      <button type="button" class="before" i18n>Before</button>
      <app-view-line
        [page]="'board'"
        [projectKey]="'FLT'"
        [projectName]="'Fleet'"
        [mayPlan]="mayPlan()"
        [view]="view()"
        [filtered]="query() !== ''"
        [gone]="gone()"
        [query]="query()"
        [kept]="kept()"
      />
    </p>
  </main>`,
})
class Host {
  readonly mayPlan = signal(true);
  readonly view = signal<OpenView>(null);
  readonly gone = signal(false);
  readonly query = signal('type=Bug&label=customer');
  readonly kept = signal('type=Bug');
}

describe('sameView', () => {
  it('compares parsed filters and the scope, never strings or the text', () => {
    expect(sameView('label=b&label=a&type=Bug', 'type=bug&label=a&label=b')).toBe(true);
    expect(sameView('type=Bug', 'type=Bug&text=pump')).toBe(true);
    // The Ideas list's keys, as a set of pairs (delivery B).
    expect(sameView('health=at_risk&stage=Done', 'stage=done&health=at_risk')).toBe(true);
    expect(sameView('f-a=1', 'f-a=2')).toBe(false);
    expect(sameView('health=at_risk', 'health=at_risk&tab=brief')).toBe(true);
    expect(sameView('type=Bug&scope=sprint', 'type=Bug')).toBe(false);
    expect(sameView('type=Bug', 'type=Task')).toBe(false);
  });
});

describe('ViewLine', () => {
  async function render(routes: Record<string, Reply | readonly Reply[]> = {}) {
    const server = fakeServer({
      'GET /projects/FLT/views': { status: 200, body: [BUGS] },
      ...routes,
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Host }]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const harness = await RouterTestingHarness.create();
    const host = await harness.navigateByUrl('/projects/FLT/board?type=Bug&label=customer', Host);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const words = () => el.querySelector('app-view-line')?.textContent?.replace(/\s+/g, ' ').trim();
    const button = (name: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('app-view-line button')].find(
        (each) => each.textContent?.trim() === name,
      );
    const settle = async () => {
      harness.fixture.detectChanges();
      await harness.fixture.whenStable();
    };
    return { harness, host, el, words, button, settle, server };
  }
  afterEach(() => vi.restoreAllMocks());

  it('offers Save as a view with V for someone who may plan, and Copy the address for someone who may not', async () => {
    const { host, words, button, settle } = await render();
    expect(words()).toBe('Save as a viewV');
    expect(button('Save as a view')?.getAttribute('aria-keyshortcuts')).toBe('V');
    host.mayPlan.set(false);
    await settle();
    expect(words()).toBe('Copy the address');
  });

  it('opens a bare name field on V, says a view needs a name, and closes on Escape with focus back where it was', async () => {
    const { el, settle } = await render();
    const before = el.querySelector<HTMLButtonElement>('.before');
    before?.focus();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }));
    await settle();
    const field = el.querySelector<HTMLInputElement>('app-view-line input');
    expect([field?.getAttribute('aria-label'), field?.placeholder]).toEqual([
      'A name for this view',
      'Name this view',
    ]);
    expect(document.activeElement).toBe(field);
    expect(el.querySelector('app-view-line')?.textContent).toContain(
      'saves it for everyone on Fleet',
    );
    field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await settle();
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('A view needs a name.');
    expect(document.activeElement).toBe(field);
    field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(el.querySelector('app-view-line input')).toBeNull();
    expect(document.activeElement).toBe(before);
  });

  it('gives focus back to Save as a view, drawn again, when Cancel closes the field', async () => {
    const { el, button, settle } = await render();
    button('Save as a view')?.click();
    await settle();
    button('Cancel')?.click();
    await settle();
    expect(document.activeElement?.textContent?.trim()).toBe('Save as a view');
    expect(el.querySelector('app-view-line input')).toBeNull();
  });

  it('saves the filters for everyone on Enter, opens the view, then toasts with Undo', async () => {
    const made = { ...BUGS, id: '019aa0c0-0000-7000-8000-000000000209', name: 'Tablet work' };
    const { el, button, settle, server } = await render({
      'POST /projects/FLT/views': { status: 201, body: made },
    });
    button('Save as a view')?.click();
    await settle();
    const field = el.querySelector<HTMLInputElement>('app-view-line input');
    if (!field) throw new Error('No field.');
    field.value = '  Tablet work ';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toContain(`view=${made.id}`));
    expect(server.calls.find((call) => call.method === 'POST')?.body).toEqual({
      page: 'board',
      name: 'Tablet work',
      query: 'type=Bug&label=customer',
    });
    await settle();
    const toast = TestBed.inject(ToastService).current();
    expect([toast?.text, toast?.action?.label]).toEqual([
      'Saved Tablet work for everyone on Fleet.',
      'Undo',
    ]);
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('keeps the caret in the field and says why when the name is taken', async () => {
    const { el, button, settle } = await render({
      'POST /projects/FLT/views': {
        status: 409,
        body: { statusCode: 409, code: 'view_name_taken', message: 'Taken' },
      },
    });
    button('Save as a view')?.click();
    await settle();
    const field = el.querySelector<HTMLInputElement>('app-view-line input');
    if (!field) throw new Error('No field.');
    field.value = 'Customer bugs';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() =>
      expect(el.querySelector('[role="alert"]')?.textContent).toBe(
        'Fleet has a view by that name already.',
      ),
    );
    expect(document.activeElement).toBe(field);
  });

  it('says a changed view in words, with the acts of who may plan, and Reset alone for who may not', async () => {
    const { host, words, settle } = await render();
    host.view.set(BUGS);
    host.query.set('type=Bug');
    await settle();
    expect(words()).toBe(
      'Customer bugs changed, for you until it is saved. Save for everyone Save as a new view Reset',
    );
    host.mayPlan.set(false);
    await settle();
    expect(words()).toBe('Customer bugs changed, for you only. Reset');
  });

  it('says nothing for a view as saved, offers Drop when it names something gone, and says a removed view', async () => {
    const { host, words, settle } = await render();
    host.view.set(BUGS);
    await settle();
    expect(words()).toBe('');
    host.gone.set(true);
    await settle();
    expect(words()).toBe('Drop what no longer exists');
    // A Viewer is offered no Drop.
    host.mayPlan.set(false);
    await settle();
    expect(words()).toBe('');
    host.mayPlan.set(true);
    // Every value gone: nothing would remain, so no Drop (a view keeps at least one value).
    host.kept.set('');
    await settle();
    expect(words()).toBe('');
    host.kept.set('type=Bug');
    host.gone.set(false);
    host.view.set('removed');
    await settle();
    expect(words()).toBe('This view was removed. Save as a viewV');
  });

  it('takes a save back with Undo: the view is removed, the page leaves it, and the removal is said', async () => {
    const made = { ...BUGS, id: '019aa0c0-0000-7000-8000-000000000209', name: 'Tablet work' };
    const { el, button, settle, server } = await render({
      'POST /projects/FLT/views': { status: 201, body: made },
      [`DELETE /projects/FLT/views/${made.id}?version=1`]: { status: 200, body: made },
    });
    button('Save as a view')?.click();
    await settle();
    const field = el.querySelector<HTMLInputElement>('app-view-line input')!;
    field.value = 'Tablet work';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toContain(`view=${made.id}`));
    TestBed.inject(ToastService).current()?.action?.run();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).not.toContain('view='));
    expect(server.calls.some((call) => call.method === 'DELETE')).toBe(true);
    await vi.waitFor(() =>
      expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
        'Removed Tablet work.',
      ),
    );
    await settle();
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('saves a changed view for everyone with Undo, which sends the query back; a refused Undo says it changed meanwhile', async () => {
    const saved = { ...BUGS, query: 'type=Bug', version: 2 };
    const { host, button, settle, server } = await render({
      [`PATCH /projects/FLT/views/${BUGS.id}`]: [
        { status: 200, body: saved },
        {
          status: 409,
          body: { statusCode: 409, code: 'view_changed', message: 'Changed' },
        },
      ],
    });
    host.view.set(BUGS);
    host.query.set('type=Bug');
    await settle();
    button('Save for everyone')?.click();
    await vi.waitFor(() =>
      expect(TestBed.inject(ToastService).current()?.text).toBe(
        'Saved Customer bugs for everyone.',
      ),
    );
    TestBed.inject(ToastService).current()?.action?.run();
    await vi.waitFor(() =>
      expect(TestBed.inject(ToastService).current()?.text).toBe(
        'Customer bugs was not put back: it changed meanwhile.',
      ),
    );
    await settle();
    expect(document.activeElement?.tagName).toBe('H1');
    expect(server.calls.filter((call) => call.method === 'PATCH').map((call) => call.body)).toEqual(
      [
        { version: 1, query: 'type=Bug' },
        { version: 2, query: 'type=Bug&label=customer' },
      ],
    );
  });

  it('drops what no longer exists by saving the kept filters and opening them; Reset goes to the view’s own link', async () => {
    const dropped = { ...BUGS, query: 'type=Bug', version: 2 };
    const { host, button, settle, server } = await render({
      [`PATCH /projects/FLT/views/${BUGS.id}`]: { status: 200, body: dropped },
    });
    host.view.set(BUGS);
    host.gone.set(true);
    await settle();
    button('Drop what no longer exists')?.click();
    await vi.waitFor(() =>
      expect(TestBed.inject(Router).url).toBe(`/projects/FLT/board?type=Bug&view=${BUGS.id}`),
    );
    expect(server.calls.find((call) => call.method === 'PATCH')?.body).toEqual({
      version: 1,
      query: 'type=Bug',
    });
    expect(TestBed.inject(ToastService).current()?.text).toBe(
      'Dropped what no longer exists from Customer bugs.',
    );
    host.gone.set(false);
    host.query.set('type=Task');
    await settle();
    button('Reset')?.click();
    await vi.waitFor(() =>
      expect(TestBed.inject(Router).url).toBe(
        `/projects/FLT/board?type=Bug&label=customer&view=${BUGS.id}`,
      ),
    );
  });

  it('puts focus on the view’s sidebar row after an Undo when the row is drawn, never on the body', async () => {
    const saved = { ...BUGS, query: 'type=Bug', version: 2 };
    const { host, button, settle } = await render({
      [`PATCH /projects/FLT/views/${BUGS.id}`]: [
        { status: 200, body: saved },
        { status: 200, body: { ...BUGS, version: 3 } },
      ],
    });
    const sidebar = document.createElement('nav');
    sidebar.id = 'wl-sidebar';
    sidebar.innerHTML = `<div data-view="${BUGS.id}"><a href="/">Customer bugs</a></div>`;
    document.body.append(sidebar);
    try {
      host.view.set(BUGS);
      host.query.set('type=Bug');
      await settle();
      button('Save for everyone')?.click();
      await vi.waitFor(() => expect(TestBed.inject(ToastService).current()?.action).toBeTruthy());
      TestBed.inject(ToastService).current()?.action?.run();
      await vi.waitFor(() =>
        expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
          'Customer bugs is back as it was.',
        ),
      );
      await settle();
      expect(document.activeElement).toBe(sidebar.querySelector('a'));
    } finally {
      sidebar.remove();
    }
  });

  it('reads the list again when someone else changed or removed the view, and says so in words', async () => {
    const { host, button, settle, server } = await render({
      [`PATCH /projects/FLT/views/${BUGS.id}`]: {
        status: 409,
        body: { statusCode: 409, code: 'view_changed', message: 'Changed' },
      },
    });
    host.view.set(BUGS);
    host.query.set('type=Bug');
    await settle();
    const reads = () => server.calls.filter((call) => call.method === 'GET').length;
    const before = reads();
    button('Save for everyone')?.click();
    await vi.waitFor(() =>
      expect(TestBed.inject(ToastService).current()?.text).toBe('Customer bugs changed meanwhile.'),
    );
    expect(reads()).toBe(before + 1);
  });

  it('offers no new view of filters that name something gone', async () => {
    const { host, words, settle } = await render();
    host.gone.set(true);
    await settle();
    expect(words()).toBe('');
  });
});
