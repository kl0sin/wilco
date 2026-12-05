import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { DeletedIssueItem } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { DeletedRow } from './deleted-row';
import { EPIC, PIOTR_REF, deletedItem } from './testing';

const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
// Local times: the day a time falls on is the viewer's.
const NOW = new Date(2026, 10, 27, 14, 0);

@Component({
  imports: [DeletedRow],
  template: `<ul>
    <li
      appDeletedRow
      [item]="item()"
      [now]="now"
      [archived]="archived()"
      [busy]="busy()"
      [inert]="inert()"
      (restore)="restored.push($event.key)"
    ></li>
  </ul>`,
})
class Host {
  readonly item = signal<DeletedIssueItem>(
    deletedItem(221, 'Route screen forgets the route after a phone call', {
      at: new Date(2026, 10, 27, 12, 0).toISOString(),
    }),
  );
  readonly archived = signal(false);
  readonly busy = signal(false);
  readonly inert = signal(false);
  readonly now = NOW;
  readonly restored: string[] = [];
}

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const row = () => el.querySelector('li') as HTMLLIElement;
  const link = () => row().querySelector<HTMLAnchorElement>('a.wl-row-link');
  const described = () =>
    (link()?.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => text(document.getElementById(id)))
      .join(' ');
  const set = async (change: (host: Host) => void) => {
    change(fixture.componentInstance);
    await fixture.whenStable();
  };
  document.body.append(el);
  return { fixture, el, row, link, described, set };
}

describe('DeletedRow', () => {
  afterEach(() => document.body.replaceChildren());

  it('is a list row: the type glyph, the key and title in the stretched link, the deleter’s face (as the issue list’s face column), the time and Restore', async () => {
    const { row, link, described } = await render();
    expect(row().classList).toContain('wl-row');
    expect(row().querySelector('app-type-icon svg')?.getAttribute('aria-label')).toBe('Bug');
    expect(link()?.getAttribute('href')).toBe('/issues/FLT-221');
    expect(text(link())).toBe('FLT-221 Route screen forgets the route after a phone call');
    // The title is never cut (the owner's whole words, 2026-12-05): it wraps, under 640 too, so no tooltip stands in for it.
    const title = link()!.querySelector('.title')!;
    expect([
      title.getAttribute('title'),
      declared(title, 'text-overflow'),
      declared(title, 'white-space'),
      declared(title, 'overflow-wrap'),
      declared(title, '-webkit-line-clamp', 'width < 640px'),
    ]).toEqual([null, '', '', 'break-word', '']);
    const who = row().querySelector('app-person-label');
    expect([text(who), who?.querySelector('app-face')?.getAttribute('aria-label')]).toEqual([
      '',
      'Anna K.',
    ]);
    const time = row().querySelector('time');
    expect([text(time), time?.getAttribute('datetime')]).toEqual([
      '2 hours ago',
      new Date(2026, 10, 27, 12, 0).toISOString(),
    ]);
    expect(described()).toBe('Deleted by Anna K. 2 hours ago.');
    const restore = row().querySelector('button');
    expect([text(restore), restore?.getAttribute('aria-label')]).toEqual([
      'Restore',
      'Restore FLT-221',
    ]);
  });

  it.each([
    [new Date(2026, 10, 26, 9, 0), 'yesterday', 'Deleted by Piotr yesterday.'],
    [new Date(2026, 10, 3, 9, 0), '3 Nov', 'Deleted by Piotr on 3 Nov.'],
    [new Date(2026, 10, 25, 9, 0), 'Wed 25 Nov', 'Deleted by Piotr on Wed 25 Nov.'],
  ])(
    'says a time of %s as “%s” in its cell and “%s” in the sentence',
    async (at, cell, sentence) => {
      const { row, described, set } = await render();
      await set((host) =>
        host.item.set(deletedItem(221, 'Route screen', { at: at.toISOString(), by: PIOTR_REF })),
      );
      expect(text(row().querySelector('time'))).toBe(cell);
      expect(described()).toBe(sentence);
    },
  );

  it('draws a deleted epic’s glyph in its own colour, as its rows do, and the default colour when it has none', async () => {
    const { row, set } = await render();
    const tone = () =>
      row()
        .querySelector<SVGElement>('app-type-icon svg')
        ?.style.getPropertyValue('--type-icon-tone');
    await set((host) =>
      host.item.set(
        deletedItem(180, 'Driver app works offline', { type: EPIC, epicColor: 'moss' }),
      ),
    );
    const moss = tone();
    await set((host) =>
      host.item.set(deletedItem(180, 'Driver app works offline', { type: EPIC, epicColor: null })),
    );
    expect([moss, tone()]).toEqual(['var(--epic-moss-ink)', 'var(--epic-indigo-ink)']);
  });

  it('emits restore on Restore, says busy while it runs, and is inert while an Undo waits', async () => {
    const { fixture, row, set } = await render();
    row().querySelector('button')?.click();
    expect(fixture.componentInstance.restored).toEqual(['FLT-221']);
    await set((host) => host.busy.set(true));
    expect(row().querySelector('button')?.getAttribute('aria-busy')).toBe('true');
    await set((host) => {
      host.busy.set(false);
      host.inert.set(true);
    });
    expect(row().hasAttribute('inert')).toBe(true);
  });

  it('shows no Restore in an archived project, and “Cannot be restored” with its reason when it is not restorable', async () => {
    const { row, described, set } = await render();
    await set((host) => host.archived.set(true));
    expect(row().querySelector('button')).toBeNull();
    await set((host) => {
      host.archived.set(false);
      host.item.set(
        deletedItem(97, 'Depot floor scanner times out', {
          restorable: false,
          type: EPIC,
          at: new Date(2026, 10, 27, 12, 0).toISOString(),
        }),
      );
    });
    expect(row().querySelector('button')).toBeNull();
    expect(text(row().querySelector('.cannot'))).toBe('Cannot be restored');
    expect(described()).toBe(
      'Deleted by Anna K. 2 hours ago. Cannot be restored Its status or type was retired after it was deleted.',
    );
  });
});
