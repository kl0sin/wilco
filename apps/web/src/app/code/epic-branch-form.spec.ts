import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CodeEpicBranchChoices } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { CodeStore } from './code.store';
import { EpicBranchForm } from './epic-branch-form';
import { midEpicBranch } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const WEB = 'dispatch-team/dispatch-web';
const API = 'dispatch-team/dispatch-api';
const CHOICES: CodeEpicBranchChoices = {
  repositories: [
    { repository: API, set: null, offered: ['feature/offline-sync-api'] },
    { repository: WEB, set: null, offered: ['feature/offline-sync', 'release/3.2'] },
  ],
};

async function render(choices: Reply, put: Reply | readonly Reply[] = ok(midEpicBranch())) {
  const server = fakeServer({
    'GET /issues/DSP-180/epic-branch/choices': choices,
    'PUT /issues/DSP-180/epic-branch': put,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const show = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ToastService, useValue: { show } },
      {
        provide: SessionStore,
        useValue: { refresh: () => Promise.resolve(), person: signal({ id: 'anna' }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(EpicBranchForm);
  fixture.componentRef.setInput('epicKey', 'DSP-180');
  const closed = vi.fn();
  fixture.componentInstance.closed.subscribe(closed);
  await fixture.whenStable();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const selects = () => [...el.querySelectorAll<HTMLButtonElement>('app-select button')];
  const pick = async (select: number, option: number) => {
    selects()[select]!.click();
    await fixture.whenStable();
    document.querySelectorAll<HTMLElement>('[role="option"]')[option]!.click();
    await fixture.whenStable();
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
  };
  return { el, text, selects, pick, submit, show, closed, fixture, calls: server.calls };
}

describe('EpicBranchForm', () => {
  afterEach(() => vi.restoreAllMocks());

  it('offers the repositories and their branches, focuses the repository, and sets the one chosen', async () => {
    const { el, text, selects, pick, submit, show, closed, calls } = await render(ok(CHOICES));
    expect(text(el.querySelector('.lead'))).toBe(
      'The branch your team merges this epic’s issues into.',
    );
    expect(selects().map((one) => text(one))).toEqual(['dispatch-api', 'feature/offline-sync-api']);
    expect(document.activeElement).toBe(selects()[0]);
    await pick(0, 1);
    expect(selects().map((one) => text(one))).toEqual(['dispatch-web', 'feature/offline-sync']);
    await submit();
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
      { repository: WEB, branch: 'feature/offline-sync' },
    ]);
    expect(show).toHaveBeenCalledWith(
      'The epic’s branch is feature/offline-sync in dispatch-web',
      'done',
    );
    expect(closed).toHaveBeenCalledWith(true);
    expect(TestBed.inject(CodeStore).epicBranch('DSP-180')?.epic.key).toBe('DSP-180');
  });

  it('with a branch set there, “Find it by the key” comes first and clears it', async () => {
    const { selects, submit, calls, fixture } = await render(
      ok({
        repositories: [{ repository: WEB, set: 'release/offline-sync', offered: ['release/3.2'] }],
      }),
    );
    expect(selects()[1]!.textContent?.trim()).toBe('release/offline-sync');
    selects()[1]!.click();
    await fixture.whenStable();
    expect(
      [...document.querySelectorAll('[role="option"]')].map((one) => one.textContent?.trim()),
    ).toEqual(['Find it by the key', 'release/offline-sync', 'release/3.2']);
    document.querySelector<HTMLElement>('[role="option"]')!.click();
    await fixture.whenStable();
    await submit();
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      repository: WEB,
      branch: null,
    });
  });

  it('with nothing to offer says so and has no Set', async () => {
    const { el, text } = await render(
      ok({ repositories: [{ repository: WEB, set: null, offered: [] }] }),
    );
    expect(text(el.querySelector('.none'))).toBe(
      'No branch to offer yet. A branch shows here once a pull request goes into it.',
    );
    expect(el.querySelector('button[type="submit"]')).toBeNull();
  });

  it('a refusal is said under the form, which stays open; Cancel closes it', async () => {
    const { el, text, submit, closed } = await render(ok(CHOICES), {
      status: 422,
      body: {
        statusCode: 422,
        code: 'validation_failed',
        message: 'x',
        fields: { branch: 'default_branch' },
      },
    });
    await submit();
    expect(text(el.querySelector('[role="alert"]'))).toBe(
      'That is the repository’s default branch. Choose the branch your team merges into.',
    );
    expect(closed).not.toHaveBeenCalled();
    [...el.querySelectorAll('button')].find((b) => text(b) === 'Cancel')!.click();
    expect(closed).toHaveBeenCalledWith(false);
  });
});
