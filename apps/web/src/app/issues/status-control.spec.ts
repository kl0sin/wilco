import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Status, Transition } from '@wilco/contracts';
import { StatusControl } from './status-control';
import { ID_PREFIX } from './id-prefix';
import { FLEET, status } from './testing';

/** The name a screen reader says: the text outside aria-hidden parts, or aria-label. */
function nameOf(node: Element | null): string {
  if (!node) return '';
  const label = node.getAttribute('aria-label');
  if (label) return label;
  const walk = (el: Node): string =>
    el instanceof Element && el.getAttribute('aria-hidden') === 'true'
      ? ''
      : el.nodeType === Node.TEXT_NODE
        ? (el.textContent ?? '')
        : [...el.childNodes].map(walk).join('');
  return walk(node).replace(/\s+/g, ' ').trim();
}

const to = (...names: string[]): Transition[] =>
  FLEET.transitions.filter((transition) => names.includes(transition.name));

async function render({
  current = status('To do'),
  transitions = to('In progress', 'Closed'),
  canMove = true,
}: { current?: Status; transitions?: Transition[]; canMove?: boolean } = {}) {
  const fixture = TestBed.createComponent(StatusControl);
  fixture.componentRef.setInput('status', current);
  fixture.componentRef.setInput('transitions', transitions);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  fixture.componentRef.setInput('canMove', canMove);
  const picked = vi.fn();
  fixture.componentInstance.picked.subscribe(picked);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const pill = () => el.querySelector<HTMLButtonElement>('button');
  const open = async () => {
    pill()?.click();
    await fixture.whenStable();
    return document.querySelector<HTMLElement>('[role="menu"]');
  };
  return { fixture, el, picked, pill, open };
}

describe('StatusControl', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('is named by the status alone, its chevron hidden', async () => {
    const { pill } = await render();
    expect([
      nameOf(pill()),
      pill()?.getAttribute('aria-label'),
      pill()?.querySelector('app-icon')?.getAttribute('aria-hidden'),
      pill()?.getAttribute('aria-haspopup'),
    ]).toEqual(['To do', null, 'true', 'menu']);
  });

  it('lists only the transitions the workflow allows, as menu items with their target’s glyph and name', async () => {
    const { open } = await render();
    const menu = await open();
    const items = [...(menu?.querySelectorAll('[role="menuitem"]') ?? [])];
    expect([
      // The heading names the menu and is no item of it.
      menu && nameOf(document.getElementById(menu.getAttribute('aria-labelledby') ?? '')),
      items.map((item) => [
        nameOf(item),
        item.querySelector('app-status-glyph svg')?.getAttribute('data-glyph'),
      ]),
    ]).toEqual([
      'Move to',
      [
        ['In progress', 'st-progress'],
        ['Closed', 'st-closed'],
      ],
    ]);
  });

  it('emits picked with the target status', async () => {
    const { open, picked, fixture } = await render();
    const menu = await open();
    menu?.querySelectorAll<HTMLElement>('[role="menuitem"]')[1]?.click();
    await fixture.whenStable();
    expect(picked.mock.calls).toEqual([[status('Closed')]]);
  });

  it('is a plain label without a ring for a person who may not move it, or when no move is left', async () => {
    for (const options of [{ canMove: false }, { transitions: [] }]) {
      TestBed.resetTestingModule();
      const { el } = await render(options);
      expect([
        el.querySelector('button'),
        el.querySelector('app-status-label') !== null,
        nameOf(el),
      ]).toEqual([null, true, 'To do']);
    }
  });

  it('returns focus to the pill on Escape', async () => {
    const { open, pill, fixture } = await render();
    const menu = await open();
    // CDK's menu reads keyCode.
    menu?.querySelector('[role="menuitem"]')?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        keyCode: 27,
        bubbles: true,
        cancelable: true,
      }),
    );
    await fixture.whenStable();
    expect([document.querySelector('[role="menu"]'), document.activeElement]).toEqual([
      null,
      pill(),
    ]);
  });
});

// Issue preview plan, task 1b.3: two instances on one screen repeat no id.
describe('StatusControl, ids', () => {
  it('names its pill status-button on the page, and with the frame’s prefix in a preview', async () => {
    const page = await render();
    expect(page.pill()?.id).toBe('status-button');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: ID_PREFIX, useValue: signal('p7-') }],
    });
    const frame = await render();
    expect(frame.pill()?.id).toBe('p7-status-button');
  });
});
