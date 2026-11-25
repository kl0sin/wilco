import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CommandPanel, type CommandPanelView, type CommandRowView } from './command-panel';

const row = (id: string, label: string, extra: Partial<CommandRowView> = {}): CommandRowView => ({
  id,
  kind: 'page',
  start: { kind: 'icon', name: 'board' },
  label,
  ...extra,
});

const ROOT: CommandPanelView = {
  crumbs: [],
  fieldLabel: 'Search or jump to',
  placeholder: 'Search Dispatch, or jump anywhere',
  query: '',
  groups: [
    {
      id: 'project',
      label: 'Dispatch',
      rows: [
        row('new-issue', 'New issue', {
          kind: 'action',
          start: { kind: 'icon', name: 'plus' },
          keyCap: 'C',
          hidden: '(C on this page)',
        }),
        row('issues', 'Issues', { start: { kind: 'icon', name: 'issues' } }),
        row('board', 'Board', { current: true }),
      ],
    },
    {
      id: 'projects',
      label: 'Other projects',
      rows: [
        row('dpf', 'Depot floor', {
          kind: 'project',
          start: { kind: 'project', project: { id: 'p2', key: 'DPF' } },
          meta: 'DPF',
        }),
      ],
    },
  ],
  selected: 'new-issue',
  message: null,
  scope: 'Titles in Dispatch, keys anywhere',
  enterVerb: 'run',
  escapeVerb: 'close',
  listMin: 0,
  slide: null,
  busy: false,
};

const STEP: CommandPanelView = {
  ...ROOT,
  crumbs: ['Move DSP-14 to', 'Done'],
  fieldLabel: 'Move DSP-14 to: Pick a resolution',
  placeholder: 'Pick a resolution',
  groups: [
    {
      id: 'allowed',
      label: 'From Code review, the workflow allows',
      rows: [
        row('qa', 'Ready for QA', {
          kind: 'option',
          start: { kind: 'status', name: 'Ready for QA', color: 'st-readyqa' },
        }),
        row('todo', 'To do', {
          kind: 'option',
          start: { kind: 'status', name: 'To do', color: 'st-todo' },
          locked: true,
          hidden: 'not allowed from Code review',
        }),
      ],
    },
  ],
  selected: 'qa',
  scope: 'Now Code review',
  enterVerb: 'choose',
  escapeVerb: 'back',
  slide: 'forward',
};

@Component({
  imports: [CommandPanel],
  template: `<app-command-panel
    [view]="view()"
    (typed)="said.push(['typed', $event])"
    (keys)="said.push(['keys', $event.key])"
    (choose)="said.push(['choose', $event])"
    (point)="said.push(['point', $event])"
    (back)="said.push(['back'])"
    (dismiss)="said.push(['dismiss'])"
  />`,
})
class Host {
  readonly view = signal<CommandPanelView>(ROOT);
  readonly panel = viewChild.required(CommandPanel);
  readonly said: unknown[][] = [];
}

async function render(view: CommandPanelView = ROOT) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.view.set(view);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = el.querySelector('input') as HTMLInputElement;
  const listbox = el.querySelector('[role="listbox"]') as HTMLElement;
  const option = (id: string) =>
    [...el.querySelectorAll<HTMLElement>('[role="option"]')].find((node) =>
      node.id.endsWith(`-${id}`),
    ) as HTMLElement;
  return { fixture, host: fixture.componentInstance, el, field, listbox, option };
}

describe('CommandPanel', () => {
  it('is a combobox over a named listbox of named groups of options', async () => {
    const { el, field, listbox, option } = await render();
    expect(el.querySelector('app-command-panel')?.classList).toContain('wl-command-menu');
    expect(field.getAttribute('role')).toBe('combobox');
    expect(field.getAttribute('aria-expanded')).toBe('true');
    expect(field.getAttribute('aria-autocomplete')).toBe('list');
    expect(field.getAttribute('aria-controls')).toBe(listbox.id);
    expect(field.getAttribute('aria-activedescendant')).toBe(option('new-issue').id);
    expect(field.getAttribute('aria-label')).toBe('Search or jump to');
    expect(field.getAttribute('placeholder')).toBe('Search Dispatch, or jump anywhere');
    expect(field.getAttribute('autocomplete')).toBe('off');
    expect(field.getAttribute('spellcheck')).toBe('false');
    const described = (field.getAttribute('aria-describedby') ?? '').split(' ');
    expect(described.map((id) => el.querySelector(`#${id}`)?.className)).toEqual([
      'message',
      'scope',
    ]);
    expect(listbox.getAttribute('aria-label')).toBe('Results');
    const groups = [...listbox.querySelectorAll('[role="group"]')];
    expect(
      groups.map((group) => {
        const label = el.querySelector(`#${group.getAttribute('aria-labelledby')}`);
        return [label?.getAttribute('role'), label?.textContent?.trim()];
      }),
    ).toEqual([
      ['presentation', 'Dispatch'],
      ['presentation', 'Other projects'],
    ]);
    const options = [...listbox.querySelectorAll('[role="option"]')];
    expect(options.length).toBe(4);
    for (const node of options) {
      expect(node.id).not.toBe('');
      expect(node.getAttribute('tabindex')).toBe('-1');
    }
    expect(options.map((node) => node.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
      'false',
    ]);
  });

  it('leaves no text in the listbox outside an option or a group label', async () => {
    const { listbox } = await render(STEP);
    const walker = document.createTreeWalker(listbox, NodeFilter.SHOW_TEXT);
    const stray: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      if (text && !node.parentElement?.closest('[role="option"], .group-label')) stray.push(text);
    }
    expect(stray).toEqual([]);
  });

  it('gives every panel its own ids, so two on one page never share one', async () => {
    const one = await render();
    const two = await render();
    expect(one.listbox.id).not.toBe(two.listbox.id);
    expect(one.option('board').id).not.toBe(two.option('board').id);
  });

  it('drops aria-activedescendant and marks nothing selected when nothing is', async () => {
    const { field, listbox } = await render({ ...ROOT, selected: null });
    expect(field.hasAttribute('aria-activedescendant')).toBe(false);
    expect(listbox.querySelectorAll('[aria-selected="true"]').length).toBe(0);
  });

  it('marks a locked option aria-disabled and says why in hidden text', async () => {
    const { option } = await render(STEP);
    const locked = option('todo');
    expect(locked.getAttribute('aria-disabled')).toBe('true');
    expect(locked.querySelector('.tw\\:sr-only')?.textContent?.trim()).toBe(
      'not allowed from Code review',
    );
    expect(option('qa').hasAttribute('aria-disabled')).toBe(false);
  });

  it('shows the key cap hidden from screen readers, with the hidden words beside it', async () => {
    const { option } = await render();
    const newIssue = option('new-issue');
    expect(newIssue.querySelector('app-key-cap')?.getAttribute('aria-hidden')).toBe('true');
    expect(newIssue.querySelector('app-key-cap')?.textContent?.trim()).toBe('C');
    expect(newIssue.hasAttribute('aria-keyshortcuts')).toBe(false);
    expect(newIssue.textContent).toContain('(C on this page)');
    expect(option('board').textContent).toContain('Current');
  });

  it('underlines matched letters and nothing else', async () => {
    const view: CommandPanelView = {
      ...ROOT,
      query: 'bo',
      groups: [
        {
          id: 'project',
          label: 'Dispatch',
          rows: [
            row('board', 'Board', { marks: [[0, 2]] }),
            row('dsp-22', 'Board columns keep their order', {
              kind: 'issue',
              start: { kind: 'status', name: 'To do', color: 'st-todo' },
              issueKey: 'DSP-22',
              keyMarks: [[4, 6]],
            }),
          ],
        },
      ],
      selected: 'board',
    };
    const { option } = await render(view);
    expect([...option('board').querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      'Bo',
    ]);
    expect(option('board').querySelector('.label')?.textContent?.trim()).toBe('Board');
    expect(
      [...option('dsp-22').querySelectorAll('app-issue-key mark')].map((mark) => mark.textContent),
    ).toEqual(['22']);
  });

  it('puts the message between the input row and the listbox, outside it, empty when there is none', async () => {
    const empty = await render();
    const message = empty.el.querySelector('.message') as HTMLElement;
    expect(message.textContent?.trim()).toBe('');
    expect(message.closest('[role="listbox"]')).toBeNull();
    expect(message.previousElementSibling?.classList).toContain('input-row');
    expect(message.nextElementSibling).toBe(empty.listbox);
    const { el } = await render({
      ...ROOT,
      groups: [],
      selected: null,
      message: {
        text: 'No DPF-99. It does not exist, or you cannot see it.',
      },
    });
    expect(el.querySelector('.message')?.textContent?.trim()).toBe(
      'No DPF-99. It does not exist, or you cannot see it.',
    );
  });

  it('lets a waiting message fade in later, and keeps an empty list at its minimum height, busy, while a search runs', async () => {
    const { el, listbox } = await render({
      ...ROOT,
      groups: [],
      selected: null,
      message: { text: 'Searching every project…', later: true },
      listMin: 240,
      busy: true,
    });
    expect([
      el.querySelector('.message')?.classList.contains('later'),
      listbox.hidden,
      listbox.style.getPropertyValue('--list-min'),
      listbox.getAttribute('aria-busy'),
    ]).toEqual([true, false, '240px', 'true']);
    const settled = await render({ ...ROOT, groups: [], selected: null, message: null });
    expect(settled.listbox.hidden).toBe(true);
  });

  it('shows Back only in a step, and the crumbs as flat text joined by chevrons', async () => {
    const root = await render();
    expect(root.el.querySelector('button[aria-label="Back"]')).toBeNull();
    expect(root.el.querySelector('.crumbs')).toBeNull();
    const { el } = await render(STEP);
    const back = el.querySelector('button[aria-label="Back"]') as HTMLElement;
    expect(back.classList).toContain('wl-icon-button');
    expect(back.getAttribute('aria-keyshortcuts')).toBe('Escape');
    const crumbs = el.querySelector('.crumbs') as HTMLElement;
    expect(crumbs.querySelector('button, a')).toBeNull();
    expect([...crumbs.children].map((node) => node.tagName.toLowerCase())).toEqual([
      'span',
      'app-icon',
      'span',
    ]);
    expect(crumbs.textContent?.trim()).toBe('Move DSP-14 toDone');
    const close = el.querySelector('button[aria-label="Close"]') as HTMLElement;
    expect(close.classList).toContain('wl-icon-button');
    expect(el.querySelector('.esc app-key-cap, app-key-cap.esc')).not.toBeNull();
  });

  it('says the footer hints hidden from screen readers, with the scope note at the end', async () => {
    const { el } = await render();
    const hints = el.querySelector('.hints') as HTMLElement;
    expect(hints.getAttribute('aria-hidden')).toBe('true');
    const words = (node: Element | null) =>
      [...(node?.querySelectorAll('kbd, .word') ?? [])].map((part) => part.textContent?.trim());
    expect(words(hints)).toEqual(['↑', '↓', 'move', '↵', 'run', 'Esc', 'close']);
    expect(el.querySelector('.foot')?.lastElementChild?.textContent?.trim()).toBe(
      'Titles in Dispatch, keys anywhere',
    );
    const step = await render({ ...STEP, enterVerb: null });
    expect(words(step.el.querySelector('.hints'))).toEqual(['↑', '↓', 'move', 'Esc', 'back']);
    // No row the arrows could reach (a miss, the wait, only locked options): no "move".
    const miss = await render({ ...ROOT, groups: [], selected: null, enterVerb: null });
    expect(words(miss.el.querySelector('.hints'))).toEqual(['Esc', 'close']);
    const locked = await render({
      ...STEP,
      groups: STEP.groups.map((group) => ({
        ...group,
        rows: group.rows.map((row) => ({ ...row, locked: true })),
      })),
      selected: null,
      enterVerb: null,
    });
    expect(words(locked.el.querySelector('.hints'))).toEqual(['Esc', 'back']);
  });

  it('marks the footer bare when it has no scope note, so narrow screens can drop it', async () => {
    const { el } = await render();
    expect(el.querySelector('.foot')?.classList.contains('bare')).toBe(false);
    const root = await render({ ...ROOT, scope: '' });
    expect(root.el.querySelector('.foot')?.classList.contains('bare')).toBe(true);
    expect(root.el.querySelector('.foot .scope')).not.toBeNull();
  });

  it('keeps another project’s name apart from a current value’s words', async () => {
    const { el } = await render({
      ...ROOT,
      groups: [
        {
          id: 'issues',
          label: 'Issues',
          rows: [
            row('DPF-4', 'Board view for the depot’s night crew', {
              kind: 'issue',
              issueKey: 'DPF-4',
              otherProject: { id: 'p-dpf', key: 'DPF', name: 'Depot floor' },
            }),
          ],
        },
      ],
    });
    const name = el.querySelector('[role="option"] .project-name');
    expect([name?.textContent?.trim(), name?.classList.contains('value-text')]).toEqual([
      'Depot floor',
      false,
    ]);
  });

  it('draws the days left with the sprint card’s words', async () => {
    const view = (daysLeft: number): CommandPanelView => ({
      ...STEP,
      groups: [
        {
          id: 'sprints',
          label: 'Sprints in Dispatch',
          rows: [row('s8', 'Route stability · active', { kind: 'option', daysLeft })],
        },
      ],
    });
    for (const [days, words] of [
      [5, '5 working days left'],
      [1, '1 working day left'],
      [0, 'No working days left'],
    ] as const) {
      const { option } = await render(view(days));
      expect(option('s8').querySelector('.meta')?.textContent?.trim()).toBe(words);
    }
  });

  it('tells what was typed, the keys, a choice, a real pointer move, Back and Close', async () => {
    const { fixture, host, el, field, option } = await render(STEP);
    field.value = 'rea';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    option('qa').click();
    option('todo').click();
    (el.querySelector('.group-label') as HTMLElement).click();
    (el.querySelector('.message') as HTMLElement).click();
    (el.querySelector('.foot') as HTMLElement).click();
    const move = (x: number, y: number) => {
      const event = new MouseEvent('pointermove', { bubbles: true });
      Object.defineProperties(event, { movementX: { value: x }, movementY: { value: y } });
      return event;
    };
    option('qa').dispatchEvent(move(0, 0));
    option('qa').dispatchEvent(move(0, 3));
    option('todo').dispatchEvent(move(2, 0));
    (el.querySelector('button[aria-label="Back"]') as HTMLElement).click();
    (el.querySelector('button[aria-label="Close"]') as HTMLElement).click();
    await fixture.whenStable();
    expect(host.said).toEqual([
      ['typed', 'rea'],
      ['keys', 'ArrowDown'],
      ['choose', 'qa'],
      ['point', 'qa'],
      ['back'],
      ['dismiss'],
    ]);
  });

  it('keeps focus in the field: a press anywhere in the card but the field, Back and Close takes none', async () => {
    const { el, field, option } = await render(STEP);
    const press = (node: Element) => {
      const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
      node.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press(option('qa'))).toBe(true);
    expect(press(el.querySelector('.foot') as Element)).toBe(true);
    expect(press(el.querySelector('.message') as Element)).toBe(true);
    expect(press(field)).toBe(false);
    expect(press(el.querySelector('button[aria-label="Back"] app-icon') as Element)).toBe(false);
    expect(press(el.querySelector('button[aria-label="Close"]') as Element)).toBe(false);
  });

  it('keeps the list at least as tall as listMin', async () => {
    const { listbox } = await render({ ...ROOT, listMin: 364 });
    expect(listbox.style.getPropertyValue('--list-min')).toBe('364px');
  });

  it('focuses its field and measures its content on request', async () => {
    const { host, field, listbox } = await render();
    host.panel().focusField();
    expect(document.activeElement).toBe(field);
    Object.defineProperty(listbox, 'scrollHeight', { configurable: true, value: 364 });
    expect(host.panel().contentHeight()).toBe(364);
  });

  it('scrolls the list, and only the list, to a newly selected option, its group label in when it is the first', async () => {
    const many: CommandPanelView = {
      ...ROOT,
      groups: [
        {
          id: 'a',
          label: 'Dispatch',
          rows: Array.from({ length: 8 }, (_, i) => row(`a${i}`, `Row ${i}`)),
        },
        {
          id: 'b',
          label: 'Other projects',
          rows: Array.from({ length: 4 }, (_, i) => row(`b${i}`, `Other ${i}`)),
        },
      ],
      selected: 'a0',
    };
    const { fixture, host, el, listbox, option } = await render(many);
    // jsdom does no layout: stub the list's box and each row's place (38 px rows, a 30 px label before each group).
    const define = (node: Element, values: Record<string, number>) =>
      Object.entries(values).forEach(([name, value]) =>
        Object.defineProperty(node, name, { configurable: true, value }),
      );
    define(listbox, { clientHeight: 152 });
    listbox.scrollTop = 0;
    const groups = [...el.querySelectorAll('[role="group"]')];
    define(groups[0] as Element, { offsetTop: 0 });
    define(groups[1] as Element, { offsetTop: 334 });
    for (let i = 0; i < 8; i++)
      define(option(`a${i}`), { offsetTop: 30 + 38 * i, offsetHeight: 38 });
    for (let i = 0; i < 4; i++)
      define(option(`b${i}`), { offsetTop: 364 + 38 * i, offsetHeight: 38 });
    const scrolled: number[] = [];
    let top = 0;
    Object.defineProperty(listbox, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
        scrolled.push(value);
      },
    });
    const intoView = vi.fn();
    Element.prototype.scrollIntoView = intoView;
    // Not on the first render.
    expect(scrolled).toEqual([]);
    const select = async (id: string) => {
      host.view.update((view) => ({ ...view, selected: id }));
      await fixture.whenStable();
    };
    await select('a1');
    expect(scrolled).toEqual([]);
    await select('a5');
    expect(scrolled).toEqual([30 + 38 * 5 + 38 - 152]);
    await select('b0');
    expect(top).toBe(364 + 38 - 152);
    await select('a0');
    expect(top).toBe(0);
    await select('b3');
    expect(top).toBe(364 + 38 * 3 + 38 - 152);
    // The first row of its group is in sight, its label is not: the label comes in too.
    top = 350;
    await select('b0');
    expect(top).toBe(334);
    expect(intoView).not.toHaveBeenCalled();
  });
});
