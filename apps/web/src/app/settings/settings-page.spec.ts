import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { GeneralSection } from './general-section';
import { SettingsPage } from './settings-page';
import { TypesSection } from './types-section';
import { FLEET_SETTINGS, answered, refused, settingsAs } from './testing';
import { setRoute } from '../../route-testing';

const ok = (body: unknown): Reply => ({ status: 200, body });

/** A section that draws nothing: the aside's sentence follows the address, not the section. */
@Component({ template: '' })
class Blank {}
const ARCHIVED = '2026-11-13T09:00:00.000Z';

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  options: { me?: Me; key?: string } = {},
) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(SettingsPage);
  setRoute('params', { key: options.key ?? 'FLT' });
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent?.trim() === name,
    );
  return { fixture, el, server, toast, text, button };
}

describe('SettingsPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the project in the header and the nav', async () => {
    const { el } = await render({ 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) });
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Settings');
    // The reading pages' crumb strip: the project (its tile is decorative), then Settings as the page here.
    const crumbs = el.querySelector('nav[aria-label="Breadcrumb"]');
    const crumb = crumbs?.querySelector<HTMLAnchorElement>('a[href="/projects/FLT"]');
    expect([
      crumb?.textContent?.replace('FLT', '').trim(),
      crumb?.querySelector('app-project-tile')?.getAttribute('aria-hidden'),
      crumbs?.querySelector('[aria-current="page"]')?.textContent?.trim(),
    ]).toEqual(['Fleet', 'true', 'Settings']);
    const nav = el.querySelector('nav[aria-label="Project settings"]');
    expect(nav?.getAttribute('aria-label')).toBe('Project settings');
    expect(
      [...(nav?.querySelectorAll('a') ?? [])].map((link) => link.getAttribute('href')),
    ).toEqual([
      '/projects/FLT/settings',
      '/projects/FLT/settings/types',
      '/projects/FLT/settings/statuses',
      '/projects/FLT/settings/workflow',
      '/projects/FLT/settings/fields',
      // A delivery project's Code and environments (code-and-releases design), before Changes.
      '/projects/FLT/settings/code',
      '/projects/FLT/settings/service',
      '/projects/FLT/settings/changes',
      // An Admin's last section (deleted issues design).
      '/projects/FLT/settings/deleted',
    ]);
    expect(nav?.querySelector('li:last-child a')?.textContent?.trim()).toBe('Deleted issues');
    // The nav comes before the content in the reading order, the note after it.
    expect(el.querySelector('aside')?.textContent).toContain('What settings change');
  });

  it.each(['Member', 'Viewer'] as const)(
    'shows a %s no Deleted issues in the nav',
    async (role) => {
      const { el } = await render({ 'GET /projects/FLT/settings': ok(settingsAs(role)) });
      const links = [...el.querySelectorAll('nav[aria-label="Project settings"] a')];
      expect(links.map((link) => link.textContent?.trim())).toEqual([
        'General',
        'Issue types',
        'Statuses',
        'Workflow',
        'Fields',
        'Code and environments',
        'Customer Service',
        'Changes',
      ]);
    },
  );

  it('offers no Code and environments on an Ideas project', async () => {
    const ideas = { ...FLEET_SETTINGS, project: { ...FLEET_SETTINGS.project, kind: 'ideas' } };
    const { el } = await render({ 'GET /projects/FLT/settings': ok(ideas) });
    const links = [...el.querySelectorAll('nav[aria-label="Project settings"] a')];
    expect(links.map((link) => link.textContent?.trim())).not.toContain('Code and environments');
    expect(links.map((link) => link.textContent?.trim())).not.toContain('Customer Service');
  });

  it('shows loading, failed with Try again, and missing states', async () => {
    let release: () => void = () => undefined;
    const waiting = new Promise<void>((resolve) => (release = resolve));
    const server = fakeServer({ 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      await waiting;
      return server.fetch(input, init);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    const fixture = TestBed.createComponent(SettingsPage);
    setRoute('params', { key: 'FLT' });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe('Loading the settings…');
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Settings');
    release();
    await fixture.whenStable();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();

    const failed = await render({
      'GET /projects/FLT/settings': ['offline', ok(FLEET_SETTINGS)],
    });
    expect(failed.el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Settings could not be loaded. Check your connection and try again.',
    );
    failed.button('Try again')?.click();
    await failed.fixture.whenStable();
    expect(failed.el.querySelector('[role="alert"]')).toBeNull();
    expect(failed.el.querySelector('nav')).not.toBeNull();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();

    const missing = await render({
      'GET /projects/FLT/settings': refused(404, 'project_not_found'),
    });
    expect(missing.el.querySelector('h1')?.textContent?.trim()).toBe('Project not found');
    expect(missing.el.querySelector('a[href="/"]')?.textContent?.trim()).toBe('All projects');
    expect(missing.el.querySelector('nav')).toBeNull();
  });

  it('shows the archived banner with Unarchive for an Admin, without it for a Member', async () => {
    const admin = await render({
      'GET /projects/FLT/settings': ok(answered(FLEET_SETTINGS, { archivedAt: ARCHIVED })),
    });
    const banner = admin.el.querySelector('app-banner [role="status"]');
    expect(banner?.getAttribute('role')).toBe('status');
    expect(banner?.textContent).toContain('Fleet is archived. It is read-only.');
    expect(admin.button('Unarchive')).toBeDefined();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();

    const member = await render(
      {
        'GET /projects/FLT/settings': ok(answered(settingsAs('Member'), { archivedAt: ARCHIVED })),
      },
      { me: PIOTR },
    );
    expect(member.text()).toContain('Fleet is archived. It is read-only.');
    expect(member.button('Unarchive')).toBeUndefined();
  });

  it('shows "Only project Admins can change these settings." to a Member', async () => {
    const member = await render(
      { 'GET /projects/FLT/settings': ok(settingsAs('Member')) },
      { me: PIOTR },
    );
    expect(member.text()).toContain('Only project Admins can change these settings.');
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const admin = await render({ 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) });
    expect(admin.text()).not.toContain('Only project Admins can change these settings.');
  });

  it('unarchives through the store and says so', async () => {
    const archived = answered(FLEET_SETTINGS, { archivedAt: ARCHIVED });
    const { fixture, server, toast, button, text } = await render({
      'GET /projects/FLT/settings': ok(archived),
      'POST /projects/FLT/unarchive': ok(answered(archived, { archivedAt: null })),
    });
    button('Unarchive')?.click();
    await fixture.whenStable();
    expect(server.calls.at(-1)).toEqual({
      method: 'POST',
      path: '/projects/FLT/unarchive',
      body: { version: 8 },
    });
    expect(toast).toHaveBeenCalledWith('Fleet is no longer archived.', 'done');
    expect(text()).not.toContain('Fleet is archived.');
  });

  it('says the server’s sentence when another Admin unarchived first', async () => {
    const archived = answered(FLEET_SETTINGS, { archivedAt: ARCHIVED });
    const { fixture, toast, button, text } = await render({
      'GET /projects/FLT/settings': [ok(archived), ok(FLEET_SETTINGS)],
      'POST /projects/FLT/unarchive': refused(409, 'project_not_archived'),
    });
    button('Unarchive')?.click();
    await fixture.whenStable();
    expect(toast).toHaveBeenCalledWith('This project is not archived.');
    expect(text()).not.toContain('Fleet is archived.');
  });

  describe('where focus goes when the controls go', () => {
    const ARCHIVED_SETTINGS = answered(FLEET_SETTINGS, { archivedAt: ARCHIVED });

    async function routed(routes: Record<string, Reply | readonly Reply[]>, url: string) {
      const server = fakeServer(routes);
      vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            {
              path: 'projects/:key/settings',
              component: SettingsPage,
              children: [
                { path: '', component: GeneralSection },
                { path: 'types', component: TypesSection },
                { path: 'deleted', component: Blank },
                { path: 'code', component: Blank },
              ],
            },
          ]),
          { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
        ],
      });
      await TestBed.inject(SessionStore).load();
      const harness = await RouterTestingHarness.create(url);
      await harness.fixture.whenStable();
      const el = harness.fixture.nativeElement as HTMLElement;
      document.body.append(el);
      const settle = async () => {
        await harness.fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve, 0));
        await harness.fixture.whenStable();
      };
      const button = (name: string) =>
        [...el.querySelectorAll<HTMLButtonElement>('button')].find(
          (node) => (node.getAttribute('aria-label') ?? node.textContent)?.trim() === name,
        );
      return { el, settle, button };
    }

    /** The leaf blocks' words (a heading, a name, a line), what is aria-hidden left out. */
    const blocks = (root: Element | null) =>
      [...(root?.querySelectorAll('h2, b, span, p') ?? [])]
        .filter((node) => !node.closest('[aria-hidden="true"]') && !node.querySelector('span, b'))
        .map((node) => node.textContent?.replace(/\s+/g, ' ').trim())
        .filter(Boolean);

    afterEach(() =>
      document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren()),
    );

    it('previews the project as others see it beside General, following the draft as one types, and the note beside the other sections', async () => {
      const { el, settle } = await routed(
        { 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) },
        '/projects/FLT/settings',
      );
      const aside = () => el.querySelector('aside');
      /** Each block of the aside as a screen reader meets it, the decorative tile left out. */
      const words = () => blocks(aside());
      expect(aside()?.querySelector('h2')?.textContent?.trim()).toBe('How others see it');
      expect(aside()?.querySelector('app-project-tile')).not.toBeNull();
      expect(words()).toEqual([
        'How others see it',
        'Fleet',
        'FLT',
        'Driver app and offline sync for depots',
        'Everyone in the organisation',
        'The preview updates as you type.',
      ]);
      const type = async (selector: string, value: string) => {
        const field = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
        if (!field) throw new Error(`no ${selector}`);
        field.value = value;
        field.dispatchEvent(new Event('input'));
        await settle();
      };
      await type('input[name="name"]', 'Depot floor');
      await type('textarea[name="description"]', '   ');
      const tile = (value: string) =>
        el.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`);
      // The third visibility (Ideas plan task 1.9), then Private.
      tile('organisation_read')?.click();
      await settle();
      expect(words()).toEqual([
        'How others see it',
        'Depot floor',
        'FLT',
        'Everyone in the organisation reads it; its members change it',
        'The preview updates as you type.',
      ]);
      tile('private')?.click();
      await settle();
      expect(words()).toEqual([
        'How others see it',
        'Depot floor',
        'FLT',
        'Private',
        'The preview updates as you type.',
      ]);
      // An emptied name is not saved: the preview keeps the stored one.
      await type('input[name="name"]', '');
      expect(aside()?.querySelector('b')?.textContent?.trim()).toBe('Fleet');
      await TestBed.inject(Router).navigateByUrl('/projects/FLT/settings/types');
      await settle();
      expect(aside()?.querySelector('h2')?.textContent?.trim()).toBe('What settings change');
      el.remove();
    });

    it('says beside Code and environments what it changes', async () => {
      const { el } = await routed(
        { 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) },
        '/projects/FLT/settings/code',
      );
      expect(blocks(el.querySelector('aside'))).toEqual([
        'What this changes',
        'These apply to Fleet only. wilco reads branches, commits and pull requests that name a Fleet key. It never writes to GitHub.',
        'A rule moves a Fleet issue the way a person would, through the workflow. Its move shows in the issue’s Activity, with Put back.',
        'Everyone in Fleet reads these commit messages, even without access to the repository.',
      ]);
      el.remove();
    });

    it('keeps the aside’s heading beside Deleted issues and says what a deleted issue keeps there, and the usual note again after it', async () => {
      const { el, settle } = await routed(
        { 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) },
        '/projects/FLT/settings/deleted',
      );
      expect(blocks(el.querySelector('aside'))).toEqual([
        'What settings change',
        'A deleted issue keeps its history, comments and links. Restored, it goes back to its place in your order.',
      ]);
      await TestBed.inject(Router).navigateByUrl('/projects/FLT/settings/types');
      await settle();
      expect(blocks(el.querySelector('aside'))).toEqual([
        'What settings change',
        'Changes apply to this project only. Every change is kept in Changes.',
      ]);
      el.remove();
    });

    it('previews the stored project for a Viewer, with no word about typing', async () => {
      const { el } = await routed(
        { 'GET /projects/FLT/settings': ok(settingsAs('Viewer')) },
        '/projects/FLT/settings',
      );
      expect(blocks(el.querySelector('aside'))).toEqual([
        'How others see it',
        'Fleet',
        'FLT',
        'Driver app and offline sync for depots',
        'Everyone in the organisation',
      ]);
      el.remove();
    });

    it('goes to Unarchive when a save is refused because the project was archived meanwhile', async () => {
      const { el, settle, button } = await routed(
        {
          'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(ARCHIVED_SETTINGS)],
          'PATCH /projects/FLT': refused(409, 'project_archived'),
        },
        '/projects/FLT/settings',
      );
      const name = el.querySelector<HTMLInputElement>('input[name="name"]');
      if (!name) throw new Error('no name field');
      name.value = 'Fleet ops';
      name.dispatchEvent(new Event('input'));
      await settle();
      const save = button('Save');
      save?.focus();
      save?.click();
      await settle();
      expect(el.querySelector('form')).toBeNull();
      expect(document.activeElement).toBe(button('Unarchive'));
      el.remove();
    });

    it('goes to Unarchive when a move of a type is refused because the project was archived meanwhile', async () => {
      const { el, settle, button } = await routed(
        {
          'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(ARCHIVED_SETTINGS)],
          'PUT /projects/FLT/types/order': refused(409, 'project_archived'),
        },
        '/projects/FLT/settings/types',
      );
      const move = button('Move Bug up');
      move?.focus();
      move?.click();
      await settle();
      expect(button('Move Bug up')).toBeUndefined();
      expect(document.activeElement).toBe(button('Unarchive'));
      el.remove();
    });

    it('goes to the page’s h1 when the role changed and the controls went', async () => {
      const { el, settle, button } = await routed(
        {
          'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(settingsAs('Member'))],
          'PUT /projects/FLT/types/order': refused(403, 'forbidden'),
        },
        '/projects/FLT/settings/types',
      );
      const move = button('Move Bug up');
      move?.focus();
      move?.click();
      await settle();
      expect(document.activeElement).toBe(el.querySelector('h1'));
      el.remove();
    });

    it('goes to Unarchive after archiving, and to Name after unarchiving', async () => {
      const { el, settle, button } = await routed(
        {
          'GET /projects/FLT/settings': ok(FLEET_SETTINGS),
          'POST /projects/FLT/archive': ok(ARCHIVED_SETTINGS),
          'POST /projects/FLT/unarchive': ok(answered(ARCHIVED_SETTINGS, { archivedAt: null })),
        },
        '/projects/FLT/settings',
      );
      const archive = button('Archive project');
      archive?.focus();
      archive?.click();
      await settle();
      [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
        .find((node) => node.textContent?.trim() === 'Archive Fleet')
        ?.click();
      await settle();
      await settle();
      expect(document.activeElement).toBe(button('Unarchive'));
      button('Unarchive')?.click();
      await settle();
      expect(document.activeElement).toBe(el.querySelector('input[name="name"]'));
      el.remove();
    });
  });
});
