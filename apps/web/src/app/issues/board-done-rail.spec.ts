import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { BoardCard, Status } from '@wilco/contracts';
import {
  BoardDoneRail,
  type DoneRoom,
  fitDoneWidth,
  foldedFor,
  lanesFit,
  readDoneChoice,
  readDoneWidth,
  storeDoneFolded,
  storeDoneWidth,
} from './board-done-rail';
import { declared } from '../ui/atoms/testing';
import { boardCard, status } from './testing';

@Component({
  imports: [BoardDoneRail],
  template: `<app-board-done-rail
    [folded]="folded()"
    [statuses]="statuses"
    [dragged]="dragged()"
    [accepts]="accepts"
    (fold)="folded.set($event)"
    ><p i18n>Done issues</p></app-board-done-rail
  >`,
})
class Host {
  readonly folded = signal(false);
  readonly statuses: Status[] = [
    { ...status('Done'), category: 'done', color: 'st-done' },
    { ...status('Closed'), category: 'done', color: 'st-closed' },
  ];
  readonly dragged = signal<BoardCard | null>(null);
  readonly refuse = new Set<string>();
  readonly accepts = (_card: BoardCard, to: Status) => !this.refuse.has(to.id);
}

describe('BoardDoneRail', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('keeps the focus on the toggle when the Done column folds and opens again', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const fold = el.querySelector<HTMLButtonElement>('.fold') as HTMLButtonElement;
    fold.focus();
    fold.click();
    await fixture.whenStable();
    const rail = el.querySelector<HTMLButtonElement>('.rail');
    expect(rail?.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(rail);
    rail?.click();
    await fixture.whenStable();
    expect(el.querySelector('p')).not.toBeNull();
    expect(document.activeElement).toBe(el.querySelector('.fold'));
    el.remove();
  });

  it('moves a little as it opens and folds after a press, by transform and opacity, and never as the board first draws it', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const rail = el.querySelector('app-board-done-rail') as HTMLElement;
    const motion = () => [rail.className.trim(), declared(rail, 'animation')];
    const first = motion();
    (el.querySelector('.fold') as HTMLElement).click();
    await fixture.whenStable();
    const folding = motion();
    (el.querySelector('.rail') as HTMLElement).click();
    await fixture.whenStable();
    expect([first, folding, motion()]).toEqual([
      ['', ''],
      ['wl-folds', expect.stringMatching(/wl-done-fold\S* var\(--dur-base\) var\(--curve-out\)/)],
      ['wl-opens', expect.stringMatching(/wl-done-open\S* var\(--dur-base\) var\(--curve-out\)/)],
    ]);
    // Only transform and opacity, a step of --shift-md: the reduced-motion tokens make it still.
    const frames = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((rule): rule is CSSKeyframesRule => rule instanceof CSSKeyframesRule)
      .filter((rule) => /wl-done-(open|fold)/.test(rule.name))
      .map((rule) => rule.cssRules[0] as CSSKeyframeRule);
    expect(frames.map((frame) => [frame.style.opacity, frame.style.transform])).toEqual([
      ['0', 'translateX(var(--shift-md))'],
      ['0', 'translateX(calc(var(--shift-md) * -1))'],
    ]);
    expect(frames.every((frame) => frame.style.length === 2)).toBe(true);
  });

  it('plays the motion only for a press: once it has played, a fold or an open the window causes changes the column at once', async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const rail = el.querySelector('app-board-done-rail') as HTMLElement;
    const ended = (name: string, type = 'animationend', on: Element = rail) => {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, 'animationName', { value: `_ngcontent-x_${name}` });
      on.dispatchEvent(event);
      fixture.detectChanges();
    };
    const played = () => ended('wl-done-fold');
    const window = async (folded: boolean) => {
      host.folded.set(folded);
      await fixture.whenStable();
      return rail.className.trim();
    };
    (el.querySelector('.fold') as HTMLElement).click();
    await fixture.whenStable();
    const pressed = rail.className.trim();
    // A child's own motion (the refusal's fade) ending says nothing about the column's.
    ended('wl-done-fold', 'animationend', el.querySelector('.rail')!);
    const child = rail.className.trim();
    played();
    // Opened by the window, folded by it again (the pressed state back): neither plays.
    expect([pressed, child, await window(false), await window(true)]).toEqual([
      'wl-folds',
      'wl-folds',
      '',
      '',
    ]);
    (el.querySelector('.rail') as HTMLElement).click();
    await fixture.whenStable();
    const opening = rail.className.trim();
    // Pressed again before the open has played: the open's motion, cut by the class that replaces it, does not cut the fold's.
    (el.querySelector('.fold') as HTMLElement).click();
    await fixture.whenStable();
    ended('wl-done-open', 'animationcancel');
    expect([opening, rail.className.trim()]).toEqual(['wl-opens', 'wl-folds']);
  });

  it('plays nothing for a window change after a press the page did not follow', async () => {
    @Component({
      imports: [BoardDoneRail],
      template: `<app-board-done-rail [folded]="folded()"
        ><p i18n>Done issues</p></app-board-done-rail
      >`,
    })
    class Deaf {
      readonly folded = signal(false);
    }
    const fixture = TestBed.createComponent(Deaf);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const rail = el.querySelector('app-board-done-rail') as HTMLElement;
    (el.querySelector('.fold') as HTMLElement).click();
    await fixture.whenStable();
    fixture.componentInstance.folded.set(true);
    await fixture.whenStable();
    expect(rail.className.trim()).toBe('');
  });

  it("is a lane of the board's drag only while folded: its zone stands for the first done status and its rail takes the focus a drop gives", async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const rail = el.querySelector('app-board-done-rail') as HTMLElement;
    // Open, the sections inside are the lanes: the host must not catch the space below them.
    expect(rail.hasAttribute('data-lane')).toBe(false);
    expect(rail.querySelector('[data-zone]')).toBeNull();
    host.folded.set(true);
    await fixture.whenStable();
    expect(rail.hasAttribute('data-lane')).toBe(true);
    const zone = rail.querySelector('[data-zone]') as HTMLElement;
    expect(zone.dataset['zone']).toBe(host.statuses[0]?.id);
    expect(zone.dataset['sorting']).toBe('off');
    expect(zone.getAttribute('aria-hidden')).toBe('true');
    expect(rail.style.getPropertyValue('--st')).toBe('var(--st-done, var(--st-done))');
    expect(rail.querySelector('[data-lane-focus]')).toBe(rail.querySelector('button.rail'));
  });

  it('names and draws the status a drop on the folded rail goes to, the first done one, and Done without any; its name for a screen reader holds the word it shows', async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    host.statuses.reverse();
    host.folded.set(true);
    await fixture.whenStable();
    const rail = (fixture.nativeElement as HTMLElement).querySelector('button.rail') as HTMLElement;
    expect([
      rail.querySelector('.word')?.textContent,
      rail.querySelector('svg')?.getAttribute('data-glyph'),
      rail.getAttribute('aria-label'),
    ]).toEqual(['Closed', 'st-closed', 'Show the Closed column']);
    const bare = TestBed.createComponent(BoardDoneRail);
    bare.componentRef.setInput('folded', true);
    await bare.whenStable();
    const word = (bare.nativeElement as HTMLElement).querySelector('.word');
    const glyph = (bare.nativeElement as HTMLElement).querySelector('svg');
    const bareRail = (bare.nativeElement as HTMLElement).querySelector('button.rail');
    expect([
      word?.textContent,
      glyph?.getAttribute('data-glyph'),
      bareRail?.getAttribute('aria-label'),
    ]).toEqual(['Done', 'st-done', 'Show the Done column']);
  });

  it("dims from pick-up for a card the workflow keeps out of Done and has the lanes' sentence for it, never for a card it takes", async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    host.folded.set(true);
    const card = boardCard('DSP-236', { status: status('In progress') });
    host.dragged.set(card);
    await fixture.whenStable();
    const rail = (fixture.nativeElement as HTMLElement).querySelector(
      'app-board-done-rail',
    ) as HTMLElement;
    expect(rail.classList.contains('refused')).toBe(false);
    expect(rail.querySelector('.refusal')).toBeNull();
    host.refuse.add(host.statuses[0]?.id as string);
    host.dragged.set({ ...card });
    await fixture.whenStable();
    expect(rail.classList.contains('refused')).toBe(true);
    expect(rail.querySelector('.refusal')?.textContent?.trim()).toBe(
      'The workflow does not go here from In progress.',
    );
    host.dragged.set(null);
    await fixture.whenStable();
    expect(rail.classList.contains('refused')).toBe(false);
  });

  it('says where a card lands while the drag lights the rail: "Lands in Done", the drop’s orange tag fading in, never while it is refused', async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    host.folded.set(true);
    await fixture.whenStable();
    const rail = (fixture.nativeElement as HTMLElement).querySelector(
      'app-board-done-rail',
    ) as HTMLElement;
    document.body.append(fixture.nativeElement);
    try {
      expect(rail.querySelector('.lands')).toBeNull();
      const card = boardCard('DSP-236', { status: status('In progress') });
      host.dragged.set(card);
      await fixture.whenStable();
      const tag = rail.querySelector('.lands') as HTMLElement;
      expect(tag.textContent?.trim()).toBe('Lands in Done');
      // Lit only while the strip stands at its end (the drag's), and then it shows.
      expect(getComputedStyle(tag).display).toBe('none');
      rail.classList.add('wl-lit');
      expect(getComputedStyle(tag).display).not.toBe('none');
      expect(declared(tag, 'background')).toContain('var(--accent)');
      expect(declared(tag, 'animation')).toMatch(/wl-fade\S* var\(--dur-base\) var\(--curve-out\)/);
      rail.classList.remove('wl-lit');
      host.refuse.add(host.statuses[0]?.id as string);
      host.dragged.set({ ...card });
      await fixture.whenStable();
      expect(rail.querySelector('.lands')).toBeNull();
    } finally {
      (fixture.nativeElement as HTMLElement).remove();
    }
  });

  it('opens by itself only where every lane fits beside it, and keeps the person’s choice while the board has room for it', () => {
    expect(readDoneChoice()).toBeNull();
    // 1440 with the sidebar open, a board 1184 px wide: six lanes do not fit beside the open column, two do.
    expect([lanesFit(1184, 6), lanesFit(1184, 2)]).toEqual([false, true]);
    // Four lanes at 1920 (1664 px) miss by 32 px.
    expect([lanesFit(1664, 4), lanesFit(1696, 4)]).toEqual([false, true]);
    // Nothing laid out (tests), or no lane known yet: it fits.
    expect([lanesFit(0, 6), lanesFit(1184, 0)]).toEqual([true, true]);
    expect(['all', 'some', 'none'].map((room) => foldedFor(null, room as DoneRoom))).toEqual([
      false,
      true,
      true,
    ]);
    // Opened by the person: open while a lane and a half fit beside it; folded by the person: folded.
    storeDoneFolded(false);
    expect(readDoneChoice()).toBe('open');
    expect(
      ['all', 'some', 'none'].map((room) => foldedFor(readDoneChoice(), room as DoneRoom)),
    ).toEqual([false, false, true]);
    storeDoneFolded(true);
    expect(readDoneChoice()).toBe('folded');
    expect(foldedFor(readDoneChoice(), 'all')).toBe(true);
  });

  it('fits the width a person gives the open column: 320 to 560, a lane and a half left beside it, kept per person in this browser', () => {
    // A board of 1000 leaves 449 beside a lane and a half (1000 − 1.5 × 330 − 2 × 28); one of 860 not even 320.
    expect(
      [
        [200, 2400],
        [400, 2400],
        [900, 2400],
        [900, 1000],
        [900, 860],
        [900, 0],
      ].map(([wanted, board]) => fitDoneWidth(wanted!, board!)),
    ).toEqual([320, 400, 560, 449, 320, 560]);
    expect(
      lanesFit(1000, 1.5, { lane: 314, gap: 16, done: fitDoneWidth(900, 1000), side: 28 }),
    ).toBe(true);
    expect(readDoneWidth('anna')).toBe(320);
    storeDoneWidth('anna', 480);
    storeDoneWidth(null, 400);
    expect([readDoneWidth('anna'), readDoneWidth('piotr'), readDoneWidth(null)]).toEqual([
      480, 320, 320,
    ]);
    localStorage.setItem('wilco.board-done-width:anna', '900');
    expect(readDoneWidth('anna')).toBe(320);
  });

  it('draws the preview pane’s grip on the open column only, where the board lets it widen', async () => {
    const fixture = TestBed.createComponent(BoardDoneRail);
    fixture.componentRef.setInput('width', 400);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const narrow = el.querySelector('app-width-grip');
    fixture.componentRef.setInput('most', 560);
    await fixture.whenStable();
    const grip = el.querySelector('app-width-grip');
    const at = [
      grip?.getAttribute('role'),
      grip?.getAttribute('aria-label'),
      grip?.getAttribute('aria-valuenow'),
      declared(grip!, 'inline-size'),
    ];
    fixture.componentRef.setInput('folded', true);
    await fixture.whenStable();
    expect([narrow, at, el.querySelector('app-width-grip')]).toEqual([
      null,
      ['separator', 'Width of the Done column', '400', 'var(--space-24)'],
      null,
    ]);
  });

  it('takes blocked storage for no choice and the least width', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readDoneChoice()).toBeNull();
    expect(readDoneWidth('anna')).toBe(320);
  });
});
