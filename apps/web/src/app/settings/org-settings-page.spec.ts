import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Me } from '@wilco/contracts';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { OrgSettingsPage } from './org-settings-page';

@Component({ template: `<p i18n>section</p>` })
class Section {}

const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const OWNER: Me = {
  ...ANNA,
  rules: [
    ...ANNA.rules,
    { action: ['read', 'updateSettings', 'defineFields'], subject: 'Organisation' },
  ],
};
const ADMIN: Me = {
  ...ANNA,
  organisationRole: 'Admin',
  rules: [...ANNA.rules, { action: ['read', 'defineFields'], subject: 'Organisation' }],
};

async function render(me: Me, url = '/settings') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        {
          path: 'settings',
          component: OrgSettingsPage,
          children: [
            { path: '', component: Section },
            { path: 'fields', component: Section },
            { path: 'github', component: Section },
            { path: 'customers', component: Section },
          ],
        },
      ]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const el = harness.routeNativeElement as HTMLElement;
  return { el, links: () => [...el.querySelectorAll('app-settings-nav a')] };
}

describe('OrgSettingsPage', () => {
  it('has the crumb, the h1, the section beside the note, and no lead for an Owner', async () => {
    const { el } = await render(OWNER);
    const crumbs = el.querySelectorAll('nav[aria-label="Breadcrumb"] span');
    expect([...crumbs].map((crumb) => [text(crumb), crumb.getAttribute('aria-current')])).toEqual([
      ['Workspace', null],
      ['Organisation', 'page'],
    ]);
    expect(text(el.querySelector('h1'))).toBe('Organisation settings');
    expect(text(el.querySelector('app-page-header p'))).toBeUndefined();
    expect([text(el.querySelector('aside h2')), text(el.querySelector('aside p'))]).toEqual([
      'What settings change',
      'Changes apply to every project in the organisation at once.',
    ]);
  });

  it('links General, Custom fields, GitHub and Customers for an organisation Admin, the one shown marked', async () => {
    const { el, links } = await render(ADMIN, '/settings/fields');
    expect(el.querySelector('app-settings-nav nav')?.getAttribute('aria-label')).toBe(
      'Organisation settings',
    );
    expect(
      links().map((link) => [
        text(link),
        link.getAttribute('href'),
        link.getAttribute('aria-current'),
      ]),
    ).toEqual([
      ['General', '/settings', null],
      ['Custom fields', '/settings/fields', 'page'],
      ['GitHub', '/settings/github', null],
      ['Customers', '/settings/customers', null],
    ]);
    expect(text(el.querySelector('app-page-header'))).toContain(
      'Only an Owner can change the name and time zone.',
    );
  });

  it('shows a Member General alone, without links, and says why nothing can be changed', async () => {
    const { el, links } = await render(PIOTR);
    expect(links()).toEqual([]);
    expect(text(el.querySelector('app-page-header'))).toContain(
      'Only an Owner can change the name and time zone.',
    );
  });
});
