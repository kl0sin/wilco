import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IssueKey } from './issue-key';
import { PriorityGlyph } from './priority-glyph';
import { SizeChip } from './size-chip';
import { StatusGlyph, dialLook } from './status-glyph';
import { TypeIcon } from './type-icon';

async function render<T>(
  component: Type<T>,
  inputs: Record<string, unknown>,
): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}
const svg = (el: HTMLElement) => el.querySelector('svg');
const STATUS_TOKENS = [
  'st-todo',
  'st-reopened',
  'st-progress',
  'st-review',
  'st-readyqa',
  'st-inqa',
  'st-done',
  'st-closed',
];

describe('parts', () => {
  it('shows a key with a quiet project part and a bold number', async () => {
    const el = await render(IssueKey, { key: 'FLT-449' });
    expect([
      el.textContent,
      el.querySelector('b')?.textContent,
      el.getAttribute('data-size'),
    ]).toEqual(['FLT-449', '449', 'xs']);
    expect((await render(IssueKey, { key: 'FLT-1', size: 'md' })).getAttribute('data-size')).toBe(
      'md',
    );
  });

  it('underlines the matched letters of a key across its prefix and number, and nothing without marks', async () => {
    const marked = await render(IssueKey, { key: 'DSP-2026', marks: [[2, 6]] });
    expect(marked.textContent).toBe('DSP-2026');
    expect([...marked.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      'P-',
      '20',
    ]);
    expect(marked.querySelector('b')?.textContent).toBe('2026');
    expect((await render(IssueKey, { key: 'DSP-2026' })).querySelector('mark')).toBeNull();
  });
  it.each([...STATUS_TOKENS, 'st-blue', 'red; background: url(x)'])(
    'draws the status glyph for %s from tokens, hidden from screen readers',
    async (color) => {
      const el = await render(StatusGlyph, { color });
      const drawn = STATUS_TOKENS.includes(color) ? color : 'st-todo';
      expect([svg(el)?.getAttribute('data-glyph'), svg(el)?.getAttribute('aria-hidden')]).toEqual([
        drawn,
        'true',
      ]);
      expect(el.innerHTML).toContain(`var(--${drawn})`);
      expect(el.innerHTML).not.toContain('url(');
    },
  );
  it.each([
    ['st-todo', 'dashed', 0],
    ['st-reopened', 'dot', 1],
    ['st-progress', 'wedge', 0],
    ['st-review', 'wedge', 1],
    ['st-readyqa', 'wedge', 2],
    ['st-inqa', 'wedge', 3],
    ['st-done', 'disc', 0],
    ['st-closed', 'disc', 1],
    ['st-blue', 'dashed', 0],
  ] as const)('draws %s as the dial of its category and step: %s, %i', (token, shape, step) => {
    const look = dialLook(token);
    expect([look.shape, look.step]).toEqual([shape, step]);
  });
  it('fills an in-progress dial further at each step: a quarter, a half, three quarters, seven eighths', () => {
    expect(
      ['st-progress', 'st-review', 'st-readyqa', 'st-inqa'].map((token) => dialLook(token).wedge),
    ).toEqual([
      'M7 7V3.4A3.6 3.6 0 0 1 10.60 7.00Z',
      'M7 7V3.4A3.6 3.6 0 0 1 7.00 10.60Z',
      'M7 7V3.4A3.6 3.6 0 1 1 3.40 7.00Z',
      'M7 7V3.4A3.6 3.6 0 1 1 4.45 4.45Z',
    ]);
  });
  it.each([
    ['task', 'Task', 'task'],
    ['bug', 'Bug', 'bug'],
    ['epic', 'Epic', 'epic'],
    ['story', 'Story', 'task'],
  ])('draws the type icon %s, named %s', async (icon, name, drawn) => {
    const el = await render(TypeIcon, { icon, name });
    expect(
      ['role', 'aria-label', 'data-icon'].map((attribute) => svg(el)?.getAttribute(attribute)),
    ).toEqual(['img', name, drawn]);
  });
  it.each([
    ['highest', false, 'highest', 'Highest priority'],
    ['high', false, 'high', 'High priority'],
    ['medium', false, null, null],
    ['low', false, null, null],
    ['lowest', false, null, null],
    ['medium', true, 'medium', null],
    ['low', true, 'low', null],
    ['lowest', true, 'lowest', null],
    ['high', true, 'high', null],
  ] as const)('shows priority %s (always: %s) as %s', async (priority, always, glyph, label) => {
    const el = await render(PriorityGlyph, { priority, always });
    expect([
      svg(el)?.getAttribute('data-glyph') ?? null,
      svg(el)?.getAttribute('aria-label') ?? null,
    ]).toEqual([glyph, label]);
    if (always) expect(svg(el)?.getAttribute('aria-hidden')).toBe('true');
  });
  it.each([
    ['highest', 'Highest priority'],
    ['high', 'High priority'],
    ['medium', 'Medium priority'],
    ['low', 'Low priority'],
    ['lowest', 'Lowest priority'],
  ] as const)('shows and names priority %s at every level when named', async (priority, label) => {
    const el = await render(PriorityGlyph, { priority, always: true, named: true });
    expect([
      svg(el)?.getAttribute('data-glyph'),
      svg(el)?.getAttribute('role'),
      svg(el)?.getAttribute('aria-label'),
      svg(el)?.getAttribute('aria-hidden') ?? null,
    ]).toEqual([priority, 'img', label, null]);
  });
  it('takes always and named as plain attributes, as a template writes them', async () => {
    // `<app-priority-glyph always named />` sets both to '' (booleanAttribute).
    const el = await render(PriorityGlyph, { priority: 'low', always: '', named: '' });
    expect([svg(el)?.getAttribute('role'), svg(el)?.getAttribute('aria-label')]).toEqual([
      'img',
      'Low priority',
    ]);
  });
  it('shows a size as a chip named for screen readers', async () => {
    const chip = (await render(SizeChip, { size: 'M' })).querySelector('[role="img"]');
    expect([chip?.getAttribute('aria-label'), chip?.textContent?.trim()]).toEqual(['Size M', 'M']);
  });

  it('leaves a plain size chip as its letters, for a sentence that already says "size"', async () => {
    const el = await render(SizeChip, { size: 'M', plain: true });
    expect([
      el.querySelector('[role]'),
      el.querySelector('[aria-label]'),
      el.querySelector('span')?.textContent?.trim(),
    ]).toEqual([null, null, 'M']);
  });
});
