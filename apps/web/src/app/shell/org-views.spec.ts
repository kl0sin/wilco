import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Me } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { OrgViews } from './org-views';

@Component({ imports: [OrgViews], template: '<aside><app-org-views /></aside>' })
class Host {}

describe('OrgViews (views design, delivery B)', () => {
  const olek = { id: '019aa0c0-0000-7000-8000-0000000000a7', name: 'Olek B.', image: null };
  const view = (n: number, name = `View ${'abcdefgh'[n]}`) => ({
    id: `019aa0c0-0000-7000-8000-0000000003${String(n).padStart(2, '0')}`,
    page: 'ideas',
    name,
    query: 'health=at_risk',
    position: n,
    version: 1,
    createdBy: olek,
    updatedBy: olek,
    updatedAt: '2026-11-27T09:00:00.000Z',
  });
  const SALES = [view(0, 'Sales'), view(1, 'Finance')];
  async function at(url: string, views: unknown[] = SALES, onBoard = true) {
    const me: Me = {
      ...(onBoard ? ANNA : PIOTR),
      ideasBoard: { key: 'IDEA', onBoard, archived: false },
    };
    const server = fakeServer({ 'GET /projects/IDEA/views': { status: 200, body: views } });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Host }]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const rows = () =>
      [...el.querySelectorAll('nav.views a')].map((link) => [
        link.textContent?.trim(),
        link.getAttribute('aria-current'),
      ]);
    return { el, rows, harness };
  }
  afterEach(() => vi.restoreAllMocks());

  it('hangs the views one icon step in, with no heading, each opening the Ideas list with its query', async () => {
    const { el, rows } = await at('/ideas');
    expect(el.querySelector('.wl-nav-group')).toBeNull();
    expect(el.querySelector('nav.views')?.classList.contains('nest')).toBe(true);
    expect(el.querySelector('nav.views')?.getAttribute('aria-label')).toBe(
      'Views of the organisation’s Ideas',
    );
    expect(rows()).toEqual([
      ['Sales', null],
      ['Finance', null],
    ]);
    expect(el.querySelector('nav.views a')?.getAttribute('href')).toBe(
      `/ideas?health=at_risk&view=${SALES[0]?.id}`,
    );
  });

  it('marks the open view as the current item under Ideas, which stays the page', async () => {
    const { rows } = await at(`/ideas?health=at_risk&view=${SALES[1]?.id}`);
    expect(rows()).toEqual([
      ['Sales', null],
      ['Finance', 'true'],
    ]);
  });

  it('marks it under the organisation’s list under its own key too, where /ideas with a query lands once a person reads more than one Ideas (Ideas per project design)', async () => {
    const { rows } = await at(`/projects/IDEA/ideas?health=at_risk&view=${SALES[0]?.id}`);
    expect(rows()).toEqual([
      ['Sales', 'true'],
      ['Finance', null],
    ]);
  });

  it('draws and reads nothing off the Ideas list, as the prototype', async () => {
    const { el } = await at('/people');
    expect(el.querySelector('nav')).toBeNull();
  });

  it('folds after five as a project’s views do', async () => {
    const { el, rows } = await at(
      '/ideas',
      Array.from({ length: 8 }, (_, n) => view(n)),
    );
    expect(rows()).toHaveLength(5);
    expect(el.querySelector('.view-fold')?.textContent?.trim()).toBe('More views');
  });

  it('says whose the view is, and gives a reader not on the board only Copy its address', async () => {
    const { el, harness } = await at('/ideas', SALES, false);
    el.querySelector<HTMLButtonElement>('.view-more')?.click();
    await harness.fixture.whenStable();
    const panel = document.querySelector('.view-menu');
    expect(panel?.querySelector('.whose')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'The organisation’s Ideas’ view, for everyone who reads it. Made by Olek B.',
    );
    expect(
      [...(panel?.querySelectorAll('[role="menuitem"]') ?? [])].map((i) => i.textContent?.trim()),
    ).toEqual(['Copy its address']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('draws nothing while the board has no view', async () => {
    const { el } = await at('/ideas', []);
    expect(el.querySelector('nav')).toBeNull();
  });
});
