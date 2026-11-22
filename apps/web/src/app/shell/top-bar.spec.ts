import { Component, signal } from '@angular/core';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { declared } from '../ui/atoms/testing';
import { TopBar } from './top-bar';

@Component({ template: '' })
class Blank {}

async function render(person: Me['user'] | null, url = '/') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      {
        provide: SessionStore,
        useValue: { person: signal(person), signOut: () => Promise.resolve(true) },
      },
    ],
  });
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(TopBar);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('TopBar', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });
  it('shows the wordmark as the way home', async () => {
    const home = (await render(null)).querySelector('a');
    expect([home?.textContent?.trim(), home?.getAttribute('href')]).toEqual(['wilco', '/']);
  });
  it('has no navigation when nobody is signed in', async () => {
    expect((await render(null)).querySelector('nav')).toBeNull();
  });
  it.each([
    ['/', 'page'],
    ['/projects/new', 'true'],
    ['/projects/FLT', null],
    ['/projects/SEC/members', 'true'],
    ['/issues/FLT-449', null],
    ['/people', null],
    ['/status', null],
  ])('marks Projects as current on %s: %s', async (url, current) => {
    const nav = (await render(ANNA.user, url)).querySelector('nav');
    const link = nav?.querySelector('a');
    expect([nav?.getAttribute('aria-label'), link?.textContent?.trim()]).toEqual([
      'Main',
      'Projects',
    ]);
    expect([link?.getAttribute('href'), link?.getAttribute('aria-current')]).toEqual([
      '/',
      current,
    ]);
  });
  it.each([
    ['/people', 'page'],
    ['/people?q=anna', 'page'],
    ['/', null],
    ['/projects/SEC/members', null],
  ])(
    'shows "People" in the nav for everyone signed in, current on /people: %s',
    async (url, current) => {
      const links = [
        ...((await render(ANNA.user, url)).querySelector('nav')?.querySelectorAll('a') ?? []),
      ];
      expect(links.map((link) => link.textContent?.trim())).toEqual(['Projects', 'People']);
      expect([links[1]?.getAttribute('href'), links[1]?.getAttribute('aria-current')]).toEqual([
        '/people',
        current,
      ]);
    },
  );
  it.each([
    ['/', false],
    ['/projects/new', false],
    ['/projects/FLT', true],
    ['/issues/FLT-449', true],
  ])('offers the project switcher on %s only inside a project: %s', async (url, shown) => {
    const el = await render(ANNA.user, url);
    expect([
      !!el.querySelector('app-project-switcher'),
      !!el.querySelector('app-user-menu'),
    ]).toEqual([shown, true]);
  });
  it('has no user menu and no theme control when nobody is signed in', async () => {
    const el = await render(null);
    expect([el.querySelector('app-user-menu'), el.querySelector('[role="radiogroup"]')]).toEqual([
      null,
      null,
    ]);
  });
  it('shows the project nav after the switcher inside a project, and none elsewhere', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]', { status: 500 }));
    const inside = await render(ANNA.user, '/projects/FLT/backlog');
    const parts = [...(inside.querySelector('header')?.children ?? [])].map((child) =>
      child.tagName.toLowerCase(),
    );
    expect(parts.indexOf('app-project-nav')).toBe(parts.indexOf('app-project-switcher') + 1);
    expect(
      inside.querySelector('nav[aria-label="Project"] a[aria-current="page"]')?.textContent?.trim(),
    ).toBe('Backlog');
    TestBed.resetTestingModule();
    const outside = await render(ANNA.user, '/people');
    expect(outside.querySelector('nav[aria-label="Project"]')).toBeNull();
    vi.restoreAllMocks();
  });
  it('keeps the bar one line from 900 px, and under it gives a project its nav line under a first line as tall as the bar', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]', { status: 500 }));
    const el = await render(ANNA.user, '/projects/FLT/backlog');
    const header = el.querySelector('header') as Element;
    const nav = el.querySelector('nav[aria-label="Project"]') as Element;
    const narrow = '(width < 900px)';
    // A long project name shrinks the switcher (its name ellipsizes) instead of wrapping the bar (design review I1).
    expect(declared(header, 'flex-wrap')).toBe('');
    expect(declared(header, 'flex-wrap', narrow)).toBe('wrap');
    // The switcher is no wider than its trigger may be, so the project nav stays beside it.
    expect(declared(el.querySelector('app-project-switcher') as Element, 'max-inline-size')).toBe(
      'var(--switcher-max)',
    );
    expect(declared(header.querySelector('.brand') as Element, 'min-block-size', narrow)).toBe(
      'var(--bar-height)',
    );
    // The nav line sits under the first line with its own padding, never pulled into it (design review I2).
    expect(declared(nav, 'flex-basis', narrow)).toBe('100%');
    expect(declared(nav, 'margin-block-start', narrow)).toBe('');
    expect(declared(nav, 'margin-block-start', '(width < 640px)')).toBe('');
    vi.restoreAllMocks();
  });
  it('shows the user menu to a signed-in person', async () => {
    const el = await render(ANNA.user);
    expect(el.querySelector('app-user-menu button[aria-haspopup="menu"]')).not.toBeNull();
  });
  it('still offers to sign out when the user menu cannot be loaded', async () => {
    const signOut = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        provideRouter([]),
        { provide: SessionStore, useValue: { person: signal(ANNA.user), signOut } },
      ],
    });
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    const [menu] = await fixture.getDeferBlocks();
    await menu?.render(DeferBlockState.Error);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-user-menu')).toBeNull();
    const button = [...el.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === 'Sign out',
    );
    button?.click();
    expect(signOut).toHaveBeenCalledOnce();
  });
});
