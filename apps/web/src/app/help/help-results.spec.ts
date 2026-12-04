import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { HelpPage } from '@wilco/contracts';
import { type HelpChoice, HelpResults } from './help-results';

const page = (path: string, title: string, also: string[] = []): HelpPage => ({
  path,
  category: path.split('/')[0] as HelpPage['category'],
  title,
  summary: `${title}, in one line.`,
  for: 'Everyone who signs in to wilco.',
  also,
  headings: [],
});
const PAGES = [
  page('start/keyboard-shortcuts', 'Keyboard shortcuts'),
  page('plan/plan-and-ship-a-release', 'Plan and ship a release', ['milestone']),
  page('admin/add-custom-fields', 'Add custom fields', ['custom field']),
];

async function render(query: string, category: HelpChoice = 'all', admin = false) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(HelpResults);
  fixture.componentRef.setInput('pages', PAGES);
  fixture.componentRef.setInput('query', query);
  fixture.componentRef.setInput('category', category);
  fixture.componentRef.setInput('admin', admin);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
  return { fixture, el, texts };
}

describe('HelpResults', () => {
  it('browses every category that has pages, Admin for people who administer, and says Admin pages are found by search', async () => {
    const member = await render('');
    expect(member.texts('h2')).toEqual(['Start', 'Plan']);
    expect(member.texts('.foot-note')).toEqual(['Pages for Admins show when you search for them.']);
    TestBed.resetTestingModule();
    const admin = await render('', 'all', true);
    expect(admin.texts('h2')).toEqual(['Start', 'Plan', 'Admin']);
    expect(admin.texts('.foot-note')).toEqual([]);
    TestBed.resetTestingModule();
    const one = await render('', 'views');
    expect([one.texts('h2'), one.texts('.sum')]).toEqual([['Views'], ['No pages here yet.']]);
  });

  it('lists what matches, best first, with its category, the word that matched and “for Admins”', async () => {
    const { el, texts } = await render('milestone');
    expect(texts('.results .pt')).toEqual(['Plan and ship a release']);
    expect(texts('.where')).toEqual(['Plan · matches “milestone”']);
    expect(el.querySelector('.results a')?.getAttribute('href')).toBe(
      '/help/plan/plan-and-ship-a-release',
    );
    TestBed.resetTestingModule();
    expect((await render('custom field')).texts('.where')).toEqual(['Admin · for Admins']);
  });

  it('on a miss offers the line for the assistant, and in a category the way to every category', async () => {
    const { el, fixture, texts } = await render('export to excel?', 'plan');
    expect(texts('h2')).toEqual(['Nothing in the guide matches “export to excel?” in Plan']);
    expect(el.querySelector('app-code-block pre, app-code-block code')?.textContent).toContain(
      'Look in wilco’s help for “export to excel” and tell me how to do it.',
    );
    let every = 0;
    fixture.componentInstance.everyCategory.subscribe(() => every++);
    el.querySelector<HTMLButtonElement>('.link-btn')?.click();
    expect(every).toBe(1);
    expect(el.querySelector('a[href="/connect"]')?.textContent?.trim()).toBe(
      'Connect your assistant',
    );
  });
});
