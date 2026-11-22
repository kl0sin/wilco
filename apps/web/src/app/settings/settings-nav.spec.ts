import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SettingsNav } from './settings-nav';

@Component({ template: '' })
class Blank {}

const ITEMS = [
  { label: 'General', link: ['/projects', 'FLT', 'settings'] },
  { label: 'Issue types', link: ['/projects', 'FLT', 'settings', 'types'] },
  { label: 'Statuses', link: ['/projects', 'FLT', 'settings', 'statuses'] },
];

async function render(url: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'projects/:key/settings', component: Blank },
        { path: 'projects/:key/settings/:section', component: Blank },
      ]),
    ],
  });
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(SettingsNav);
  fixture.componentRef.setInput('items', ITEMS);
  fixture.componentRef.setInput('label', 'Project settings');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const links = () => [...el.querySelectorAll('a')];
  return { fixture, el, links };
}

describe('SettingsNav', () => {
  it('is a nav named by its label', async () => {
    const { el, links } = await render('/projects/FLT/settings');
    const nav = el.querySelector('nav');
    expect(nav?.getAttribute('aria-label')).toBe('Project settings');
    expect(links().map((link) => [link.textContent?.trim(), link.getAttribute('href')])).toEqual([
      ['General', '/projects/FLT/settings'],
      ['Issue types', '/projects/FLT/settings/types'],
      ['Statuses', '/projects/FLT/settings/statuses'],
    ]);
  });

  it('marks the current section with aria-current="page"', async () => {
    const { links } = await render('/projects/FLT/settings/types');
    // General is the parent address of every section: only its own address makes it current.
    expect(links().map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    TestBed.resetTestingModule();
    const general = await render('/projects/FLT/settings');
    expect(general.links().map((link) => link.getAttribute('aria-current'))).toEqual([
      'page',
      null,
      null,
    ]);
  });

  it('becomes a list above the content at 390 px', async () => {
    const { el } = await render('/projects/FLT/settings');
    // One list for both layouts: a column beside the content, and below 640 px rows of pills above it (the page's grid puts it first).
    const list = el.querySelector('nav > ul');
    expect([list?.children.length, list?.classList.contains('links')]).toEqual([3, true]);
  });
});
