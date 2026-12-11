import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CodeGithub, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import {
  CODE_GITHUB,
  CODE_GITHUB_CREATED,
  CODE_GITHUB_NONE,
  CODE_GITHUB_SUSPENDED,
  CODE_NOW,
} from '../code/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { NOW } from '../ui/format/now';
import { OrgGithubSection } from './org-github-section';

const ok = (body: unknown): Reply => ({ status: 200, body });

async function render(github: CodeGithub | Reply, me: Me = ANNA as Me) {
  const server = fakeServer({
    'GET /code/github': 'connection' in (github as object) ? ok(github) : (github as Reply),
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      { provide: NOW, useValue: () => CODE_NOW },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(OrgGithubSection);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined = el) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return { el, text, fixture, calls: server.calls };
}

describe('OrgGithubSection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('connected: who it is connected as, when GitHub was last heard, Manage on GitHub, then every repository wilco hears with the projects that use it', async () => {
    const { el, text } = await render(CODE_GITHUB);
    expect(text(el.querySelector('h2'))).toBe('GitHub');
    expect(
      [...el.querySelectorAll('.connected p, .connected a')].map((node) => text(node)),
    ).toEqual([
      'Connected as the app wilco-dispatch on dispatch-team',
      'Since Thu 12 Nov · last heard from GitHub 2 minutes ago',
      'Manage on GitHub',
    ]);
    expect(el.querySelector('.connected a')?.getAttribute('target')).toBe('_blank');
    expect(text(el.querySelector('h3'))).toBe('Repositories wilco hears');
    expect([...el.querySelectorAll('.repos li')].map((row) => text(row))).toEqual([
      'dispatch-api Used by Dispatch',
      'dispatch-web Used by Dispatch, Depot floor, and another project',
      'depot-kiosk Not used by any project yet',
    ]);
    // Nothing to tick here: each project ticks its own.
    expect(el.querySelector('input')).toBeNull();
  });

  it('suspended: says GitHub suspended it in place of when it was last heard', async () => {
    const { el, text } = await render(CODE_GITHUB_SUSPENDED);
    expect(text(el.querySelector('.connected .quiet'))).toBe(
      'GitHub has suspended the app on dispatch-team. Nothing is heard until it is unsuspended there.',
    );
  });

  it('not connected: the two steps, the organisation field and Create the GitHub App, a link to wilco’s connect page', async () => {
    const { el, text, fixture } = await render(CODE_GITHUB_NONE);
    expect(text(el.querySelector('.lead'))).toBe(
      'Connect once for the whole organisation. Each project then picks its repositories in its Settings › Code and environments.',
    );
    expect([...el.querySelectorAll('.steps b')].map((b) => text(b))).toEqual([
      'Create wilco’s app on GitHub',
      'Install it on your repositories',
    ]);
    expect(
      [...el.querySelectorAll('.steps > li')].map((li) => li.getAttribute('aria-current')),
    ).toEqual(['step', null]);
    const create = [...el.querySelectorAll('a')].find((a) => text(a) === 'Create the GitHub App')!;
    expect(create.getAttribute('href')).toBe('/api/v1/code/github/connect');
    const field = el.querySelector<HTMLInputElement>('input[name="account"]')!;
    field.value = 'dispatch-team';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(create.getAttribute('href')).toBe('/api/v1/code/github/connect?account=dispatch-team');
    expect(text(el.querySelector('.card > p.quiet:last-child'))).toBe(
      `GitHub must reach this install over HTTPS, at ${location.host}.`,
    );
    // A name GitHub cannot have is said under the field, and the link is not followed.
    field.value = 'dispatch team';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    const click = new MouseEvent('click', { cancelable: true });
    create.dispatchEvent(click);
    await fixture.whenStable();
    expect(click.defaultPrevented).toBe(true);
    expect(text(el.querySelector('app-form-field.account'))).toContain(
      'A GitHub name has letters, digits and hyphens only.',
    );
  });

  it('created: Install it on GitHub, through wilco’s install route', async () => {
    const { el, text } = await render(CODE_GITHUB_CREATED);
    const install = [...el.querySelectorAll('a')].find((a) => text(a) === 'Install it on GitHub');
    expect(install?.getAttribute('href')).toBe(CODE_GITHUB.connection.app!.installUrl);
    const steps = [...el.querySelectorAll('.steps > li')];
    expect(steps.map((li) => li.getAttribute('aria-current'))).toEqual([null, 'step']);
    expect(text(steps[0])).toBe(
      'Create wilco’s app on GitHub Done. wilco fills in the details. You confirm on GitHub.',
    );
    expect(el.querySelector('input[name="account"]')).toBeNull();
  });

  it('tells a person who may not connect GitHub who does, with nothing to try again', async () => {
    const { el, text } = await render({ status: 403, body: { code: 'forbidden' } });
    expect(text(el.querySelector('.quiet'))).toBe(
      'An organisation Owner or Admin connects GitHub.',
    );
    expect(el.querySelector('button')).toBeNull();
  });

  it('says when GitHub could not be read, with Try again', async () => {
    const { el, text } = await render({ status: 500, body: {} });
    expect(text(el)).toContain('GitHub could not be loaded.');
    expect([...el.querySelectorAll('button')].map((b) => text(b))).toEqual(['Try again']);
  });
});
