import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SAMPLE_PAGES, StyleguidePage, type SamplePage } from './styleguide-page';
import { setRoute } from '../../route-testing';

async function render(sample: SamplePage | string) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(StyleguidePage);
  setRoute('params', { sample });
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
  return { fixture, el, texts };
}

describe('StyleguidePage', () => {
  it.each(SAMPLE_PAGES.map((page) => [page.sample]))(
    'shows the %s sample as a whole page, with exactly one h1 and the styleguide host class',
    async (sample) => {
      const { el, texts } = await render(sample);
      expect([texts('h1').length, el.classList.contains('wl-styleguide')]).toEqual([1, true]);
    },
  );

  it('shows the loading state with skeleton rows hidden from screen readers, after its status', async () => {
    const { el, texts } = await render('loading');
    expect(texts('[role="status"]')).toEqual(['Loading projects…']);
    const rows = el.querySelectorAll('.wl-skeleton');
    expect([
      rows.length > 0,
      [...rows].every((row) => row.closest('[aria-hidden="true"]')),
    ]).toEqual([true, true]);
  });

  it('shows the header with a crumb, a long heading, its lead, two actions and the help last', async () => {
    const { el, texts } = await render('header');
    expect([texts('a').at(0), texts('h1'), texts('a, button').length]).toEqual([
      'All projects',
      ['Projektverwaltungsübersichtsseite für Außendienstmitarbeiter'],
      4,
    ]);
    const help = el.querySelector<HTMLButtonElement>('.actions > button:last-child');
    expect([help?.getAttribute('aria-label'), help?.getAttribute('aria-keyshortcuts')]).toEqual([
      'Help: Plan and ship a release',
      '?',
    ]);
  });

  it('shows the empty states, with and without the way to create', async () => {
    expect((await render('empty')).texts('h2, a')).toEqual([
      'New project',
      'Start with your first project',
      'New project',
    ]);
    expect((await render('empty-member')).texts('h2, a')).toEqual(['No projects yet']);
  });

  it('counts each press of Try again on the failed sample, so a test can see the press arrived', async () => {
    const { fixture, el, texts } = await render('failed');
    expect(texts('.tries')).toEqual(['Tries so far: 0']);
    el.querySelector('button')?.click();
    el.querySelector('button')?.click();
    await fixture.whenStable();
    expect(texts('.tries')).toEqual(['Tries so far: 2']);
  });

  it('shows trying again as the failed state with a busy Try again', async () => {
    const { el, texts } = await render('retrying');
    expect([
      texts('[role="alert"]'),
      el.querySelector('button')?.getAttribute('aria-busy'),
    ]).toEqual([['The projects could not be loaded.'], 'true']);
  });

  it('shows the stage as a page of its own: a card in its column and a foot across it, not inside a page', async () => {
    const { el, texts } = await render('stage');
    expect([
      el.querySelector('app-page'),
      texts('app-stage .wl-card h1'),
      texts('app-stage [foot]'),
    ]).toEqual([null, ['A stage card'], ['Runs on wilco Open source']]);
  });

  it('answers a sample it does not know with a page of its own, one h1 and the way back', async () => {
    const { texts } = await render('nothing-here');
    expect([texts('h1'), texts('a')]).toEqual([['No such sample'], ['All samples']]);
  });
});
