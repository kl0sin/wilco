import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ForYouComing } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
import { ComingStrip } from './coming-strip';
import { FY_COMING, FY_NOTHING_COMING, FY_NOW, fyAt } from './testing';

@Component({
  imports: [ComingStrip],
  template: `<app-coming-strip [coming]="coming()" [narrow]="narrow()" />`,
})
class Host {
  readonly coming = input.required<ForYouComing>();
  readonly narrow = input(false);
}

async function render(coming: ForYouComing, narrow = false) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: NOW, useValue: () => FY_NOW }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('coming', coming);
  fixture.componentRef.setInput('narrow', narrow);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).querySelector('app-coming-strip') as HTMLElement;
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const facts = (strip: HTMLElement) => [...strip.querySelectorAll('section > .fact')];

describe('ComingStrip (2026-12-21 For you home design, "The strip")', () => {
  it('draws each sprint with its big line, its meter and its end', async () => {
    const strip = await render(FY_COMING);
    const [dispatch, yard] = facts(strip).filter((fact) => fact.classList.contains('sprint'));
    expect(words(dispatch?.querySelector('.head'))).toBe('Sprint 2 Dispatch');
    expect(dispatch?.querySelector('.head b')?.textContent).toBe('Sprint 2');
    expect(dispatch?.querySelector('.head app-icon')).not.toBeNull();
    expect(words(dispatch?.querySelector('.big'))).toBe('5 working days left');
    expect(dispatch?.querySelector('app-sprint-meter')?.getAttribute('aria-label')).toBe(
      'Working day 6 of 10',
    );
    expect(words(dispatch?.querySelector('.under'))).toBe('Ends Sun 6 Dec');
    expect(words(yard?.querySelector('.big'))).toBe('Began today');
    expect(words(yard?.querySelector('.head'))).toBe('Sprint 1 Yard check');
  });

  it('draws each release with its due day, before which sprint, and its keys as links then and others', async () => {
    const strip = await render(FY_COMING);
    const release = facts(strip).find((fact) => fact.classList.contains('release'));
    expect(words(release?.querySelector('.head'))).toBe('1.1 Dispatch');
    expect(words(release?.querySelector('.big'))).toBe('Due Thursday');
    const [day, keys] = [...(release?.querySelectorAll('.under') ?? [])];
    expect(words(day)).toBe('Thu 3 Dec, before Sprint 2 ends');
    expect(words(keys)).toBe('Yours not done: DSP-216, DSP-212, DSP-210 and others');
    const links = [...(keys?.querySelectorAll('a') ?? [])];
    expect(links.map((link) => [link.getAttribute('href'), link.dataset['peek']])).toEqual([
      ['/issues/DSP-216', 'DSP-216'],
      ['/issues/DSP-212', 'DSP-212'],
      ['/issues/DSP-210', 'DSP-210'],
    ]);
    // The day is the organisation's day (`coming.today`): a target passed reads "Was due", plain.
    const passed = await render({
      ...FY_COMING,
      today: '2026-12-04',
      releases: [{ ...FY_COMING.releases[0]!, beforeSprint: null, mine: [], more: false }],
    });
    const was = facts(passed).find((fact) => fact.classList.contains('release'));
    expect(words(was?.querySelector('.big'))).toBe('Was due Thu 3 Dec');
    expect(was?.querySelector('.late')).toBeNull();
    expect(words(was?.querySelector('.under'))).toBe('Thu 3 Dec');
    expect(was?.querySelectorAll('.under').length).toBe(1);
    const far = await render({
      ...FY_COMING,
      releases: [{ ...FY_COMING.releases[0]!, target: '2027-01-10' }],
    });
    expect(words(far.querySelector('.release .big'))).toBe('Due Sun 10 Jan');
  });

  it('draws a request’s time in orange from its soonAt and in the danger red once late', async () => {
    const strip = await render(FY_COMING);
    const [late, soon] = facts(strip).filter((fact) => fact.classList.contains('request'));
    expect(words(late?.querySelector('.head'))).toBe('Northwind DSP-243');
    expect(words(late?.querySelector('.big'))).toBe('Reply late');
    expect([late?.classList.contains('late'), late?.classList.contains('soon')]).toEqual([
      true,
      false,
    ]);
    expect(words(soon?.querySelector('.big'))).toBe('Reply by 13:00');
    expect([soon?.classList.contains('soon'), soon?.classList.contains('late')]).toEqual([
      true,
      false,
    ]);
    const title = soon?.querySelector('.under a');
    expect([words(title), title?.getAttribute('href'), title?.getAttribute('data-peek')]).toEqual([
      'Route export leaves out the last stop',
      '/issues/DSP-242',
      'DSP-242',
    ]);
    // Before its soonAt the time is plain ink; a solve due later in the week says its day.
    const plain = await render({
      ...FY_COMING,
      requests: [
        {
          ...FY_COMING.requests[1]!,
          clock: { kind: 'due', target: 'solve', at: fyAt(31, 14, 0), soonAt: fyAt(31, 11, 0) },
        },
      ],
    });
    const solve = plain.querySelector('.request');
    expect(words(solve?.querySelector('.big'))).toBe('Solve by Tue 14:00');
    expect([solve?.classList.contains('soon'), solve?.classList.contains('late')]).toEqual([
      false,
      false,
    ]);
  });

  it('draws no box: no card, ring, shadow or fill on a fact', async () => {
    const strip = await render(FY_COMING);
    expect(strip.querySelector('.wl-card, .card')).toBeNull();
    // A bare element of the page: no border, no fill.
    const bare = getComputedStyle(document.body.appendChild(document.createElement('div')));
    for (const part of [strip, strip.querySelector('section'), ...facts(strip)] as HTMLElement[]) {
      const style = getComputedStyle(part);
      expect([style.borderStyle, style.backgroundColor]).toEqual([
        bare.borderStyle,
        bare.backgroundColor,
      ]);
      expect(style.boxShadow).not.toMatch(/inset|px/);
    }
  });

  it('lays two facts a line when narrow, a sprint on a line of its own', async () => {
    const wide = await render(FY_COMING);
    expect(wide.classList.contains('narrow')).toBe(false);
    const fill = getComputedStyle(wide.querySelector('section') as HTMLElement);
    expect(fill.gridTemplateColumns).toMatch(/^repeat\(auto-fill, minmax\(/);
    const narrow = await render(FY_COMING, true);
    expect(narrow.classList.contains('narrow')).toBe(true);
    const two = getComputedStyle(narrow.querySelector('section') as HTMLElement);
    expect(two.gridTemplateColumns).toBe('repeat(2, minmax(0px, 1fr))');
    expect(getComputedStyle(narrow.querySelector('.sprint') as HTMLElement).gridColumn).toBe(
      '1 / -1',
    );
    expect(getComputedStyle(narrow.querySelector('.release') as HTMLElement).gridColumn).not.toBe(
      '1 / -1',
    );
  });

  it('is a section named Coming, and draws nothing with nothing coming', async () => {
    const strip = await render(FY_COMING);
    const section = strip.querySelector('section');
    expect(section?.getAttribute('aria-label')).toBe('Coming');
    expect(facts(strip).map((fact) => fact.className.split(' ')[1])).toEqual([
      'sprint',
      'sprint',
      'release',
      'request',
      'request',
    ]);
    const none = await render(FY_NOTHING_COMING);
    expect(none.querySelector('section')).toBeNull();
    expect(words(none)).toBe('');
  });
});
