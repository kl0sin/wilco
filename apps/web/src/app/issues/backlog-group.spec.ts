import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { EpicSummary, IssueListItem } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { BacklogGroup } from './backlog-group';
import { shareOf } from './epic-share';
import type { Moved } from './backlog-list';
import type { GroupId } from './placement';
import { backlogItem, EPICS, OFFLINE, SPRINTS } from './testing';

const OFFLINE_EPIC = EPICS.items[0] as EpicSummary;
const inOffline = (...keys: string[]) => keys.map((key) => backlogItem(key, { parent: OFFLINE }));

/** One group as the page draws it. */
@Component({
  imports: [BacklogGroup],
  template: `<app-backlog-group
    [id]="id()"
    [epic]="epic()"
    [items]="items()"
    [open]="open()"
    [failed]="failed()"
    [hasMore]="hasMore()"
    [sprints]="sprints"
    [usesSprints]="usesSprints()"
    [canPlan]="canPlan()"
    [filtered]="filtered()"
    [quiet]="quiet()"
    [revision]="revision()"
    (fold)="toggles = toggles + 1"
    (retry)="retries = retries + 1"
    (more)="mores = mores + 1"
    (moved)="moves.push($event)"
  />`,
})
class Host {
  readonly id = signal<GroupId>('epic:FLT-180');
  readonly epic = signal<EpicSummary | null>(OFFLINE_EPIC);
  readonly items = signal<readonly IssueListItem[] | null>(inOffline('FLT-1', 'FLT-2'));
  readonly open = signal(true);
  readonly failed = signal(false);
  readonly hasMore = signal(false);
  readonly canPlan = signal(true);
  readonly usesSprints = signal(true);
  readonly filtered = signal(false);
  readonly quiet = signal(false);
  readonly revision = signal(0);
  readonly sprints = SPRINTS.sprints;
  toggles = 0;
  retries = 0;
  mores = 0;
  readonly moves: Moved[] = [];
}

async function render(change: (host: Host) => void = () => undefined) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  change(fixture.componentInstance);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const fold = () => el.querySelector<HTMLButtonElement>('h3 button.fold');
  const rows = () =>
    [...el.querySelectorAll('li[data-key]')].map((li) => li.getAttribute('data-key'));
  return { fixture, host: fixture.componentInstance, el, text, fold, rows };
}

describe('shareOf', () => {
  it('floors each share, never shows a share above zero as 0 %, and 100 % only when every issue is done', () => {
    expect(shareOf({ todo: 0, inProgress: 0, done: 0 })).toBeNull();
    expect(shareOf({ todo: 3, inProgress: 1, done: 1 })).toEqual({ done: 20, inProgress: 20 });
    expect(shareOf({ todo: 299, inProgress: 0, done: 1 })).toEqual({ done: 1, inProgress: 0 });
    expect(shareOf({ todo: 1, inProgress: 0, done: 299 })).toEqual({ done: 99, inProgress: 0 });
    expect(shareOf({ todo: 0, inProgress: 0, done: 300 })).toEqual({ done: 100, inProgress: 0 });
    expect(shareOf({ todo: 1, inProgress: 2, done: 0 })).toEqual({ done: 0, inProgress: 66 });
  });
});

describe('BacklogGroup', () => {
  it("heads the group with its fold, the tag with its name hidden, the epic's name as the heading, its key, the share and a link to the epic", async () => {
    const { el, text, fold } = await render((host) =>
      host.epic.set({ ...OFFLINE_EPIC, children: { todo: 2, inProgress: 1, done: 2 } }),
    );
    const button = fold();
    expect(button?.getAttribute('aria-expanded')).toBe('true');
    // Its name says the share as words; no count anywhere.
    expect(button?.getAttribute('aria-label')).toBe(
      'Driver app works offline in tunnels and car parks FLT-180, 40% done, 20% in progress',
    );
    expect(button?.querySelector('app-epic-tag')?.getAttribute('data-name')).toBe('hidden');
    expect(text(button?.querySelector('.name'))).toBe(
      'Driver app works offline in tunnels and car parks',
    );
    // Whole words, never an ellipsis (the owner, 2026-12-05): the name wraps and the fold grows with it.
    expect([
      declared(button!.querySelector('.name')!, 'text-overflow'),
      declared(button!.querySelector('.name')!, 'white-space'),
      declared(button!, 'block-size'),
      declared(button!, 'min-block-size'),
    ]).toEqual(['', '', '', 'var(--control-xl)']);
    expect(text(button?.querySelector('app-issue-key'))).toBe('FLT-180');
    expect(text(el.querySelector('.share .percent'))).toBe('40% done');
    const bar = el.querySelector<HTMLElement>('.share .bar');
    expect(bar?.getAttribute('aria-hidden')).toBe('true');
    // Its parts are scaled to the shares: the motion rule moves a transform, never a width.
    expect([
      bar?.style.getPropertyValue('--done'),
      bar?.style.getPropertyValue('--moving'),
    ]).toEqual(['0.4', '0.2']);
    const open = el.querySelector('a.open');
    expect(open?.getAttribute('aria-label')).toBe('Open FLT-180');
    expect(open?.getAttribute('href')).toBe('/issues/FLT-180');
    // No grip: the head itself is the pointer's drag surface.
    expect(el.querySelector('.grip')).toBeNull();
    expect(el.textContent).not.toMatch(/\bof \d|\d+ issues/);
  });

  it('says "No issues yet" for an epic with no issues, and names the list by its fold', async () => {
    const { el, text, fold } = await render((host) => {
      host.epic.set({ ...OFFLINE_EPIC, children: { todo: 0, inProgress: 0, done: 0 } });
      host.items.set([]);
    });
    expect(text(el.querySelector('.share'))).toBe('No issues yet');
    expect(el.querySelector('.share .bar')).toBeNull();
    expect(fold()?.getAttribute('aria-label')).toBe(
      'Driver app works offline in tunnels and car parks FLT-180, No issues yet',
    );
    expect(text(el.querySelector('.drop'))).toBe(
      'No issues in this epic yet. Drag a row here, or use Move to on a row.',
    );
  });

  it('says what is left is in a sprint when the epic has issues but none here', async () => {
    const { el, text } = await render((host) => host.items.set([]));
    expect(text(el.querySelector('.drop'))).toBe('Everything open of this epic is in a sprint.');
  });

  it('in a project with sprints off, says nothing is open in it instead (sprints switch design)', async () => {
    const { el, text } = await render((host) => {
      host.items.set([]);
      host.usesSprints.set(false);
    });
    expect(text(el.querySelector('.drop'))).toBe('Nothing open in this epic.');
  });

  it("draws the rows as the backlog's rows, without the tag, and Show more with no number", async () => {
    const { el, rows, text, host, fixture } = await render((host) => host.hasMore.set(true));
    expect(rows()).toEqual(['FLT-1', 'FLT-2']);
    expect(el.querySelector('li[data-key] app-epic-tag')).toBeNull();
    expect(el.querySelector('ul')?.getAttribute('aria-labelledby')).toBe(
      el.querySelector('button.fold')?.id,
    );
    const more = [...el.querySelectorAll('button')].find((b) => text(b) === 'Show more');
    more?.click();
    await fixture.whenStable();
    expect(host.mores).toBe(1);
  });

  it('folds: a closed group renders no rows, no sentence and no Show more, and its fold says so', async () => {
    const { el, rows, fold, host, fixture } = await render((host) => host.hasMore.set(true));
    fold()?.click();
    expect(host.toggles).toBe(1);
    host.open.set(false);
    await fixture.whenStable();
    expect(fold()?.getAttribute('aria-expanded')).toBe('false');
    expect(rows()).toEqual([]);
    expect(el.querySelector('.drop')).toBeNull();
    expect([...el.querySelectorAll('button')].map((b) => b.textContent?.trim())).not.toContain(
      'Show more',
    );
  });

  it('shows its rows loading under the head, then "This group did not load." with Try again', async () => {
    const { el, text, host, fixture } = await render((host) => host.items.set(null));
    expect(el.querySelectorAll('.state .wl-skeleton').length).toBeGreaterThan(0);
    expect(el.querySelector('.state')?.getAttribute('aria-busy')).toBe('true');
    host.failed.set(true);
    await fixture.whenStable();
    expect(text(el.querySelector('.state p'))).toBe('This group did not load.');
    const again = el.querySelector<HTMLButtonElement>('.state button');
    expect(text(again)).toBe('Try again');
    again?.click();
    expect(host.retries).toBe(1);
  });

  it('slides what follows the group for --dur-base written in seconds, as the production build writes it', async () => {
    let resized: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) => {
      const style = real(node, pseudo);
      const read = style.getPropertyValue.bind(style);
      style.getPropertyValue = (name: string) => (name === '--dur-base' ? '.18s' : read(name));
      return style;
    });
    const slides: [Keyframe[], KeyframeAnimationOptions][] = [];
    const animate = (keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      slides.push([keyframes, options]);
      return { startTime: 0 } as unknown as Animation;
    };
    let height = 140;
    const kept = [
      [Element.prototype, 'animate', { value: animate }],
      [document, 'timeline', { value: { currentTime: 0 } }],
      [HTMLElement.prototype, 'offsetHeight', { get: () => height }],
    ] as const;
    const was = kept.map(([on, name]) => Object.getOwnPropertyDescriptor(on, name));
    for (const [on, name, value] of kept)
      Object.defineProperty(on, name, { ...value, configurable: true });
    try {
      const { el } = await render();
      el.querySelector('app-backlog-group')?.after(document.createElement('div'));
      height = 96;
      resized();
      expect(slides).toEqual([
        [
          [{ transform: 'translateY(44px)' }, { transform: 'none' }],
          expect.objectContaining({ duration: 180, composite: 'add' }),
        ],
      ]);
    } finally {
      kept.forEach(([on, name], i) => {
        const before = was[i];
        if (before) Object.defineProperty(on, name, before);
        else delete (on as unknown as Record<string, unknown>)[name];
      });
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it('draws "No epic" with its fold only: no grip, tag, key, share or link, and its own empty sentence', async () => {
    const { el, text, fold } = await render((host) => {
      host.id.set('epic:none');
      host.epic.set(null);
      host.items.set([]);
    });
    expect(text(fold())).toBe('No epic');
    expect(fold()?.getAttribute('aria-label')).toBe('No epic');
    expect(el.querySelector('.grip, app-epic-tag, app-issue-key.key, .share, a.open')).toBeNull();
    expect(text(el.querySelector('.drop'))).toBe('Every issue here has an epic.');
  });

  describe('under a filter (filters design, "Grouped by epic under a filter")', () => {
    it('says "Nothing matches these filters." in place of its rows for an epic’s group and "No epic", never the epic-specific sentences', async () => {
      const { el, text, host, fixture } = await render((host) => {
        host.items.set([]);
        host.filtered.set(true);
      });
      expect(text(el.querySelector('.drop'))).toBe('Nothing matches these filters.');
      host.epic.set({ ...OFFLINE_EPIC, children: { todo: 0, inProgress: 0, done: 0 } });
      await fixture.whenStable();
      expect(text(el.querySelector('.drop'))).toBe('Nothing matches these filters.');
      host.id.set('epic:none');
      host.epic.set(null);
      await fixture.whenStable();
      expect(text(el.querySelector('.drop'))).toBe('Nothing matches these filters.');
    });

    it('says it to a person who may not plan as well, and still takes a drop on its whole card', async () => {
      const { el, text } = await render((host) => {
        host.items.set([]);
        host.filtered.set(true);
        host.canPlan.set(false);
      });
      expect(text(el.querySelector('.drop'))).toBe('Nothing matches these filters.');
      expect(el.querySelector('[data-lane]')?.hasAttribute('data-drop-whole')).toBe(true);
    });

    it('keeps its head and its unfiltered share', async () => {
      const { el, text } = await render((host) => {
        host.items.set([]);
        host.filtered.set(true);
      });
      expect(text(el.querySelector('.share .percent'))).toMatch(/% done$/);
      expect(el.querySelector('.share .bar')).not.toBeNull();
      expect(el.querySelector('button.fold')?.getAttribute('aria-label')).toContain('FLT-180');
    });

    it('words its first-row item by the row it goes above, "Above FLT-1", from the third row shown only', async () => {
      const { el, fixture } = await render((host) => {
        host.items.set(inOffline('FLT-1', 'FLT-2', 'FLT-3'));
        host.filtered.set(true);
      });
      const menu = async (key: string) => {
        el.querySelector<HTMLButtonElement>(
          `li[data-key="${key}"] app-backlog-handle button`,
        )?.click();
        await fixture.whenStable();
        const items = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map(
          (item) => item.textContent?.replace(/\s+/g, ' ').trim(),
        );
        document.querySelector('.cdk-overlay-container')?.replaceChildren();
        return items;
      };
      expect(await menu('FLT-3')).toContain('Above FLT-1');
      expect(await menu('FLT-3')).not.toContain('To the top');
      expect(await menu('FLT-2')).not.toContain('Above FLT-1');
      expect(await menu('FLT-1')).not.toContain('Above FLT-1');
    });

    it('says nothing of its own while epics head the groups and are never their rows (quiet)', async () => {
      const { el } = await render((host) => {
        host.items.set([]);
        host.filtered.set(true);
        host.quiet.set(true);
      });
      expect(el.querySelector('.drop')).toBeNull();
      expect(el.querySelectorAll('li[data-key]')).toHaveLength(0);
      expect(el.querySelector('button.fold')).not.toBeNull();
    });

    it('swaps its rows on a new answer of the filter without motion: what follows does not slide, the rows do not fade in; a later change slides again', async () => {
      let resized: () => void = () => undefined;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: () => void) {
            resized = callback;
          }
          observe = vi.fn();
          disconnect = vi.fn();
        },
      );
      const slides: Keyframe[][] = [];
      const animate = (keyframes: Keyframe[]) => {
        slides.push(keyframes);
        return { startTime: 0 } as unknown as Animation;
      };
      let height = 140;
      const kept = [
        [Element.prototype, 'animate', { value: animate }],
        [document, 'timeline', { value: { currentTime: 0 } }],
        [HTMLElement.prototype, 'offsetHeight', { get: () => height }],
      ] as const;
      const was = kept.map(([on, name]) => Object.getOwnPropertyDescriptor(on, name));
      for (const [on, name, value] of kept)
        Object.defineProperty(on, name, { ...value, configurable: true });
      try {
        const { el, host, fixture } = await render();
        el.querySelector('app-backlog-group')?.after(document.createElement('div'));
        // The answer of a new filter: one row instead of two, the card shorter at once.
        height = 96;
        host.items.set(inOffline('FLT-2'));
        host.revision.set(1);
        await fixture.whenStable();
        resized();
        expect(slides).toEqual([]);
        // Show more under the same filter: the groups below slide as ever.
        height = 140;
        host.items.set(inOffline('FLT-2', 'FLT-7'));
        await fixture.whenStable();
        resized();
        expect(slides[0]).toEqual([{ transform: 'translateY(-44px)' }, { transform: 'none' }]);
      } finally {
        kept.forEach(([on, name], i) => {
          const before = was[i];
          if (before) Object.defineProperty(on, name, before);
          else delete (on as unknown as Record<string, unknown>)[name];
        });
        vi.unstubAllGlobals();
      }
    });
  });
});
