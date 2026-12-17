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
    <li
      appForYouRow
      [item]="item()"
      [me]="me"
      [open]="open()"
      [opened]="opened()"
      [acted]="acted()"
      [place]="place()"
    ></li>
  </ul>`,
})
class Host {
  readonly item = input.required<ForYouItem>();
  readonly open = input(false);
  readonly opened = input(false);
  readonly acted = input<string | null>(null);
  readonly place = input<string | null>(null);
  protected readonly me = FY_ANNA.id;
}

async function render(
  item: ForYouItem,
  more: { open?: boolean; opened?: boolean; acted?: string | null; place?: string | null } = {},
) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: NOW, useValue: () => FY_NOW }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('item', item);
  for (const [name, value] of Object.entries(more)) fixture.componentRef.setInput(name, value);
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

  it('draws wilco’s mark and name for an act without a person (a code rule’s move)', async () => {
    const base = byKey('DSP-224');
    const row = await render({
      ...base,
      acts: [{ kind: 'moved', actor: null, viaMcp: false, at: base.at, status: 'Code review' }],
    });
    const why = row.querySelector('.why');
    expect(why?.querySelector('app-face')).toBeNull();
    expect(why?.querySelector('app-mark')).not.toBeNull();
    expect(words(why)).toBe('wilco moved it to Code review');
  });

  it('draws a request’s company mark after the title and says a late request with wilco’s mark (Customer Service plan, Task 8)', async () => {
    const base = byKey('DSP-224');
    const row = await render({
      ...base,
      issue: { ...base.issue, customer: 'Northwind' },
      acts: [{ kind: 'late', actor: null, viaMcp: false, at: base.at, target: 'reply' }],
    } as ForYouItem);
    expect(words(row.querySelector('.title app-request-mark'))).toBe('Northwind');
    const why = row.querySelector('.why');
    expect(why?.querySelector('app-mark')).not.toBeNull();
    expect(why?.querySelector('.reason')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'DSP-224, Northwind’s request, is late for its first reply.',
    );
    expect(why?.querySelector('b')?.textContent).toBe('Northwind’s request');
  });

  it('draws a customer who wrote in the portal with their dashed face, never a colleague’s (review I4)', async () => {
    const base = byKey('DSP-224');
    const lena = { id: '019aa0c0-0000-7000-8000-000000000901', name: 'Lena P.', image: null };
    const row = await render({
      ...base,
      issue: { ...base.issue, customer: 'Northwind' },
      acts: [{ kind: 'commented', actor: lena, viaMcp: false, viaPortal: true, at: base.at }],
      quote: null,
    } as ForYouItem);
    const why = row.querySelector('.why');
    expect(why?.querySelector('app-face')).toBeNull();
    expect(why?.querySelector('app-customer-face')).not.toBeNull();
    expect(why?.querySelector('.reason')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Lena P. wrote',
    );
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

  it('names an idea’s place before the time on its first line, never inside the reason, when the person reads more than one Ideas (Ideas per project design, "For you")', async () => {
    const row = await render(byKey('IDEA-3'), { place: 'in Dispatch’s ideas' });
    expect(words(row.querySelector('.why'))).toBe(
      'Piotr set it to At risk: “The signature pad draws off-centre on the small tablets; a fix is in review.”',
    );
    expect(words(row.querySelector('.when'))).toBe('in Dispatch’s ideas · Fri 27 Nov');
    const place = row.querySelector('.place');
    expect(row.querySelector('a')?.getAttribute('aria-describedby')).toContain(place?.id);
  });

  it('is unread (600) while not opened, quiet (400, --text2) once opened; it carries no mark', async () => {
    const fresh = await render(byKey('DSP-253'));
    expect(fresh.classList.contains('unread')).toBe(true);
    expect(fresh.querySelector('app-changed-mark')).toBeNull();
    TestBed.resetTestingModule();
    const opened = await render(byKey('DPF-88'));
    expect(opened.classList.contains('unread')).toBe(false);
  });

  // For you plan, task 2b.1 and 2b.2: the row opens the pane and turns quiet in place.
  it('opens the pane: its link is an opener of the issue preview, current while the pane shows it', async () => {
    const closed = await render(byKey('DSP-253'));
    expect(closed.querySelector('a')?.dataset['peek']).toBe('DSP-253');
    expect(closed.querySelector('a')?.getAttribute('aria-current')).toBeNull();
    TestBed.resetTestingModule();
    const open = await render(byKey('DSP-253'), { open: true });
    expect(open.querySelector('a')?.getAttribute('aria-current')).toBe('true');
  });

  it('turns quiet once opened during the visit, and says what the person did in place of the reason', async () => {
    const opened = await render(byKey('DSP-253'), { opened: true });
    expect(opened.classList.contains('unread')).toBe(false);
    expect(words(opened.querySelector('.why'))).toBe('Maja W. assigned it to you');
    TestBed.resetTestingModule();
    const acted = await render(byKey('DSP-253'), {
      opened: true,
      acted: 'You commented at 09:41',
    });
    expect(words(acted.querySelector('.why .acted'))).toBe('You commented at 09:41');
    // The reason keeps its room unseen and unsaid, so the row keeps its height.
    const said = acted.querySelector('.why .said');
    expect([said?.classList.contains('gone'), said?.getAttribute('aria-hidden')]).toEqual([
      true,
      'true',
    ]);
    expect(words(said)).toBe('Maja W. assigned it to you');
    // The line stays the row's describer: the whole row is still said.
    const link = acted.querySelector('a');
    expect(link?.getAttribute('aria-describedby')).toContain(acted.querySelector('.why')?.id);
  });

  it('says the person’s own token as You, over MCP', async () => {
    const row = await render(byKey('DSP-266'));
    expect(words(row.querySelector('.why'))).toMatch(
      /^You moved it to Review and commented, over MCP: “Renamed/,
    );
  });
});
