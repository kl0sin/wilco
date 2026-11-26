import { TestBed } from '@angular/core/testing';
import { declared } from '../ui/atoms/testing';
import { BacklogHandle, type LabelledMove } from './backlog-handle';

const MOVES: LabelledMove[] = [
  { kind: 'up', to: 'backlog', place: { before: 'FLT-530' }, label: 'Move up' },
  { kind: 'down', to: 'backlog', place: { after: 'FLT-533' }, label: 'Move down' },
  { kind: 'top', to: 'backlog', place: { at: 'top' }, label: 'To the top' },
  { kind: 'bottom', to: 'backlog', place: { at: 'bottom' }, label: 'To the bottom' },
  { kind: 'list', to: 14, place: { at: 'bottom' }, label: 'Sprint 14 · active' },
  { kind: 'list', to: 15, place: { at: 'bottom' }, label: 'Sprint 15' },
];

async function render({ moves = MOVES, held = false } = {}) {
  const fixture = TestBed.createComponent(BacklogHandle);
  fixture.componentRef.setInput('key', 'FLT-531');
  fixture.componentRef.setInput('moves', moves);
  fixture.componentRef.setInput('held', held);
  const picked = vi.fn();
  fixture.componentInstance.pick.subscribe(picked);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = el.querySelector('button') as HTMLButtonElement;
  const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
  const open = async () => {
    button.click();
    await fixture.whenStable();
    return menu();
  };
  return { fixture, el, button, picked, menu, open };
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

describe('BacklogHandle', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('is a menu button named Move and the key, which tells the shortcut and is at least 24 px', async () => {
    const { button } = await render();
    expect([
      button.getAttribute('aria-label'),
      button.getAttribute('aria-haspopup'),
      button.getAttribute('aria-keyshortcuts'),
      button.querySelector('app-icon')?.getAttribute('aria-hidden'),
    ]).toEqual(['Move FLT-531', 'menu', 'Alt+ArrowUp Alt+ArrowDown', 'true']);
  });

  it('opens Move to with every move of the row, the other lists after a separator', async () => {
    const { open } = await render();
    const menu = await open();
    const panel = menu?.closest('.wl-menu-panel');
    expect(words(panel?.querySelector('.heading'))).toBe('Move to');
    expect(menu?.getAttribute('aria-labelledby')).toBe(panel?.querySelector('.heading')?.id);
    expect([...(menu?.querySelectorAll('[role="menuitem"]') ?? [])].map(words)).toEqual([
      'Move up',
      'Move down',
      'To the top',
      'To the bottom',
      'Sprint 14 · active',
      'Sprint 15',
    ]);
    const separators = menu?.querySelectorAll('[role="separator"]') ?? [];
    expect(separators.length).toBe(1);
    expect(words(separators[0]?.nextElementSibling)).toBe('Sprint 14 · active');
  });

  it('leaves the separator out when the row has no move within its list', async () => {
    const { open } = await render({ moves: MOVES.slice(4) });
    const menu = await open();
    expect(menu?.querySelector('[role="separator"]')).toBeNull();
  });

  it('emits the move picked', async () => {
    const { open, picked, fixture } = await render();
    const menu = await open();
    (menu?.querySelectorAll<HTMLElement>('[role="menuitem"]')[5] as HTMLElement).click();
    await fixture.whenStable();
    expect(picked).toHaveBeenCalledWith(MOVES[5]);
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it('does not open the menu while held (a drag just ended on it), and opens it on a click', async () => {
    const { fixture, open, menu } = await render({ held: true });
    expect(await open()).toBeNull();
    fixture.componentRef.setInput('held', false);
    await fixture.whenStable();
    expect(await open()).not.toBeNull();
    expect(menu()).not.toBeNull();
  });

  it('rings the handle while its menu is open, and gives Move to 44 px rows below the split through the menu item token', async () => {
    const { button, open } = await render();
    const menu = await open();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(declared(button, 'box-shadow')).toBe('var(--ring-open)');
    expect(declared(menu as Element, '--menu-item-height', '(width < 900px)')).toBe(
      'var(--control-xxl)',
    );
  });

  it('in the grouped backlog, finds a sprint or an epic by typing, heads the sprints and the epics, draws each epic’s tag and key, and says how joining works', async () => {
    const fixture = TestBed.createComponent(BacklogHandle);
    fixture.componentRef.setInput('key', 'FLT-2');
    fixture.componentRef.setInput('grouped', true);
    fixture.componentRef.setInput('moves', [
      { kind: 'up', to: 'epic:FLT-180', place: { before: 'FLT-1' }, label: 'Move up' },
      {
        kind: 'list',
        to: 15,
        place: { at: 'bottom' },
        label: 'Sprint 15',
        section: 'Into a sprint',
      },
      {
        kind: 'list',
        to: 'epic:FLT-212',
        place: {},
        label: 'Depot handover',
        epic: { key: 'FLT-212', title: 'Depot handover', color: 'moss' },
        meta: 'FLT-212',
        section: 'Into an epic',
      },
      { kind: 'list', to: 'epic:none', place: {}, label: 'No epic', section: 'Into an epic' },
    ] satisfies LabelledMove[]);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    await fixture.whenStable();
    const panel = document.querySelector('[role="menu"]')?.closest('.wl-menu-panel');
    expect(panel?.querySelector('input[type="search"]')?.getAttribute('aria-label')).toBe(
      'Find a sprint or an epic',
    );
    expect([...(panel?.querySelectorAll('.section') ?? [])].map(words)).toEqual([
      'Into a sprint',
      'Into an epic',
    ]);
    expect(words(panel?.querySelector('.hint'))).toBe(
      'Into an epic keeps its place in your order. Alt+Arrow moves it inside its group.',
    );
    expect(panel?.querySelectorAll('[role="separator"]')).toHaveLength(2);
    expect(panel?.querySelector('[role="menuitem"] app-epic-tag')).not.toBeNull();
  });
});
