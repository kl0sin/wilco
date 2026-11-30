import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ForYouItem } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
import { ForYouRow } from './for-you-row';
import { FY_ANNA, FY_FOLLOW, FY_NEEDS, FY_NOW } from './testing';

@Component({
  imports: [ForYouRow],
  template: `<ul class="wl-list">
    <li appForYouRow [item]="item()" [me]="me"></li>
  </ul>`,
})
class Host {
  readonly item = input.required<ForYouItem>();
  protected readonly me = FY_ANNA.id;
}

async function render(item: ForYouItem) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: NOW, useValue: () => FY_NOW }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('item', item);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).querySelector('li') as HTMLLIElement;
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const byKey = (key: string) =>
  [...FY_NEEDS, ...FY_FOLLOW].find((item) => item.issue.key === key) as ForYouItem;

describe('ForYouRow (For you design, "The page": the row)', () => {
  it('is a list row of two lines: status glyph, key, title and time; then the face and the reason', async () => {
    const row = await render(byKey('DSP-224'));
    expect(row.classList.contains('wl-row')).toBe(true);
    expect(row.querySelector('app-status-glyph')).not.toBeNull();
    expect(row.querySelector('app-issue-key')?.getAttribute('data-size')).toBe('sm');
    const link = row.querySelector('a');
    expect([words(link), link?.getAttribute('href')]).toEqual([
      'Keep the map tiles for the whole route',
      '/issues/DSP-224',
    ]);
    expect(row.querySelector('time')?.getAttribute('datetime')).toBe(byKey('DSP-224').at);
    expect(words(row.querySelector('time'))).toBe('Fri 27 Nov');
    const why = row.querySelector('.why');
    expect(why?.querySelector('app-face')).not.toBeNull();
    expect(words(why)).toBe('Jan S. closed DSP-219, which blocked it');
    expect(why?.querySelector('b')?.textContent).toBe('Jan S.');
    // The link is described by the key, the time and the reason, so the whole row is said.
    const described = (link?.getAttribute('aria-describedby') ?? '').split(' ');
    expect(described.map((id) => row.querySelector(`#${id}`)?.tagName)).toEqual([
      'APP-ISSUE-KEY',
      'TIME',
      'P',
    ]);
  });

  it('draws the Ideas glyph where an issue has its status, and goes to the idea’s own page', async () => {
    const row = await render(byKey('IDEA-3'));
    expect(row.querySelector('app-status-glyph')).toBeNull();
    expect(row.querySelector('app-type-icon')).not.toBeNull();
    expect(row.querySelector('a')?.getAttribute('href')).toBe('/issues/IDEA-3');
    expect(words(row.querySelector('.why'))).toBe(
      'Piotr set it to At risk: “The signature pad draws off-centre on the small tablets; a fix is in review.”',
    );
  });

  it('is unread (600) while not opened, quiet (400, --text2) once opened; it carries no mark', async () => {
    const fresh = await render(byKey('DSP-253'));
    expect(fresh.classList.contains('unread')).toBe(true);
    expect(fresh.querySelector('app-changed-mark')).toBeNull();
    TestBed.resetTestingModule();
    const opened = await render(byKey('DPF-88'));
    expect(opened.classList.contains('unread')).toBe(false);
  });

  it('says the person’s own token as You, over MCP', async () => {
    const row = await render(byKey('DSP-266'));
    expect(words(row.querySelector('.why'))).toMatch(
      /^You moved it to Review and commented, over MCP: “Renamed/,
    );
  });
});
