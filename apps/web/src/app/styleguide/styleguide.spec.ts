import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ThemeService } from '../theme/theme.service';
import { CATEGORIES, Styleguide, type StyleguideCategory } from './styleguide';
import { setRoute } from '../../route-testing';

/** Draws one category's page, or with none the index. */
async function render(category?: StyleguideCategory) {
  // The route's data is there when the router makes the page.
  if (category) setRoute('data', { category });
  const fixture = TestBed.createComponent(Styleguide);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

function button(el: HTMLElement, name: string): HTMLButtonElement {
  const found = [...el.querySelectorAll('button')].find(
    (node) => node.textContent?.replace(/\s+/g, ' ').trim() === name,
  );
  if (!found) throw new Error(`no button named ${name}`);
  return found;
}

describe('Styleguide', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));
  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    localStorage.clear();
  });

  it('shows the select’s pill look in a row: set values filled, unset ones as an outline', async () => {
    const { el } = await render('controls');
    const row = el.querySelector(
      'section[aria-labelledby="styleguide-property-controls"] .pills',
    ) as HTMLElement;
    expect(
      [...row.querySelectorAll('app-select')].map((select) => [
        select.getAttribute('data-look'),
        select.querySelector('button')?.classList.contains('unset'),
      ]),
    ).toEqual([
      ['pill', false],
      ['pill', false],
      ['pill', true],
      ['pill', true],
      ['pill', false],
    ]);
  });

  it('shows the shell: the sidebar open, folded and folded with the beacon hovered, each with the current row and the beacon; the board parts the folded Done rail', async () => {
    const { el } = await render('layout-and-shell');
    const section = el.querySelector('section[aria-labelledby="styleguide-shell"]') as HTMLElement;
    const rails = [...section.querySelectorAll<HTMLElement>('.shell-sample')];
    expect([
      section.querySelector('h2')?.textContent?.trim(),
      rails.map((rail) => [
        rail.dataset['rail'],
        rail.classList.contains('wl-collapsed'),
        rail.querySelector('.wl-fold-shut')?.classList.contains('wl-shown'),
        rail.querySelector('.wl-beacon app-mark') !== null,
        [...rail.querySelectorAll('.wl-nav-link[aria-current]')].map((link) =>
          link.textContent?.trim(),
        ),
      ]),
    ]).toEqual([
      'Shell',
      [
        ['open', false, false, true, ['Board']],
        ['folded', true, false, true, ['Board']],
        ['hovered', true, true, true, ['Board']],
      ],
    ]);
    const boardPage = await render('board');
    const board = boardPage.el.querySelector(
      'section[aria-labelledby="styleguide-board"]',
    ) as HTMLElement;
    const rail = board.querySelector<HTMLButtonElement>('app-board-done-rail button');
    expect([rail?.getAttribute('aria-label'), rail?.getAttribute('aria-expanded')]).toEqual([
      'Show the Done column',
      'false',
    ]);
    rail?.click();
    await boardPage.fixture.whenStable();
    expect(board.textContent).toContain('Opened here: nothing changes in the styleguide.');
  });

  it('shows the issue parts as they are: status controls, four rails, the move panel on demand, the banner and the issue rows', async () => {
    const { el, fixture } = await render('issue');
    const section = el.querySelector(
      'section[aria-labelledby="styleguide-issue-parts"]',
    ) as HTMLElement;
    expect(section.querySelector('h2')?.textContent?.trim()).toBe('Issue parts');
    expect([
      section.querySelectorAll('app-status-control').length,
      section.querySelectorAll('app-details-rail').length,
      section.querySelector('app-move-panel'),
      section.querySelector('app-conflict-banner'),
      section.querySelectorAll('ul[aria-label="Issues"] > li').length,
      section.querySelectorAll('app-issue-list .wl-skeleton').length > 0,
      // Two status controls and two rails more in the container sample, at 639 and 641 px (issue preview plan, task 1b.4), and one more control in the live updates' header writing its title.
    ]).toEqual([6, 6, null, null, 5, true]);
    button(section, 'Move to Closed').click();
    await fixture.whenStable();
    expect(section.querySelectorAll('app-move-panel input[type="radio"]').length).toBe(3);
    button(section, 'Move to In progress').click();
    await fixture.whenStable();
    expect(section.querySelectorAll('app-move-panel input[type="radio"]').length).toBe(0);
    button(section, 'Show a conflict').click();
    await fixture.whenStable();
    expect(section.querySelector('app-conflict-banner [role="alert"]')?.textContent?.trim()).toBe(
      'This issue changed while you were editing. Your change was not saved.',
    );
  });

  it('shows the planning parts: meters, tallies, backlog rows for a planner, with labels and for a Viewer, three sprint cards, and the dialog and the busy confirm on demand', async () => {
    // Foundations first: both pages read the one root route of the spec, which the second render points at its own category.
    const glyphs = (await render('foundations')).el.querySelector(
      '[aria-labelledby="styleguide-glyphs"] app-sprint-meter',
    );
    const { el, fixture } = await render('backlog');
    const section = el.querySelector(
      'section[aria-labelledby="styleguide-planning"]',
    ) as HTMLElement;
    const lists = [...section.querySelectorAll(':scope app-planning-parts .list app-backlog-list')];
    expect([
      section.querySelector('h2')?.textContent?.trim(),
      section.querySelectorAll('app-sprint-meter').length,
      section.querySelectorAll('app-size-tally').length,
      lists.map((list) => list.querySelectorAll('app-backlog-handle').length),
      section.querySelectorAll('app-sprint-card').length,
      // The cards add the active meter, the planned cards' tallies and the empty one's drop sentence.
      section.textContent?.includes('Drop issues here, or use Move to on an issue.'),
      glyphs,
      // Each meter sample says its state under it, so the samples tell apart by eye.
      [...section.querySelectorAll('.meter .caption')].map((caption) =>
        caption.textContent?.trim(),
      ),
    ]).toEqual([
      'Planning',
      7 + 1,
      4 + 2,
      [5, 0, 0, 0],
      3,
      true,
      null,
      [
        'First day',
        'Mid-sprint',
        'Last day',
        'A weekend',
        'Before it begins',
        'Four weeks',
        'After it ended',
      ],
    ]);
    button(section, 'End Sprint 14 now').click();
    await fixture.whenStable();
    const confirm = document.querySelector('[role="dialog"]');
    expect(confirm?.querySelector('h2')?.textContent?.trim()).toBe('End Sprint 14 now?');
    (
      [...(confirm?.querySelectorAll('button') ?? [])].find(
        (node) => node.textContent?.trim() === 'Cancel',
      ) as HTMLButtonElement
    ).click();
    await fixture.whenStable();
  });
  it('dates the history sample’s changes as the Changes section does, and puts focus on the first change that arrived when the foot goes', async () => {
    const { el, fixture } = await render('settings');
    const history = el.querySelector(
      'section[aria-labelledby="styleguide-config-parts"] ol.wl-entries',
    ) as HTMLElement;
    const times = () =>
      [...history.querySelectorAll('time')].map((time) => [
        time.getAttribute('datetime'),
        time.textContent?.trim(),
      ]);
    expect(times()).toEqual([
      ['2026-11-20T14:35', 'Fri 20 Nov, 14:35'],
      ['2026-11-19T09:12', 'Thu 19 Nov, 09:12'],
    ]);
    const foot = el.querySelector<HTMLButtonElement>(
      'section[aria-labelledby="styleguide-config-parts"] app-entries-foot button',
    );
    foot?.focus();
    foot?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(times().slice(2)).toEqual([
        ['2026-11-16T08:00', 'Mon 16 Nov, 08:00'],
        ['2025-11-03T10:20', 'Mon 3 Nov 2025, 10:20'],
      ]);
    });
    expect(
      el.querySelector('section[aria-labelledby="styleguide-config-parts"] app-entries-foot'),
    ).toBeNull();
    expect(document.activeElement).toBe(history.querySelectorAll('li')[2]);
  });

  it('shows the configuration parts of milestone 7: banners, the history foot, rail values, compact swatches, held and described controls', async () => {
    const { el, fixture } = await render('settings');
    const section = el.querySelector(
      'section[aria-labelledby="styleguide-config-parts"]',
    ) as HTMLElement | null;
    expect(section?.querySelector('h2')?.textContent?.trim()).toBe('Configuration parts');
    if (!section) return;
    const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
    const describedBy = (node: Element | null) =>
      (node?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => text(document.getElementById(id)))
        .join(' ');
    // The banner with its action and without one, each a polite status.
    expect(
      [...section.querySelectorAll('app-banner [role="status"]')].map((banner) => [
        text(banner.querySelector('p')),
        text(banner.querySelector('button')),
      ]),
    ).toEqual([
      ['Fleet is archived. It is read-only.', 'Unarchive'],
      ['Logistics of northern warehouses is archived. It is read-only.', undefined],
    ]);
    // The history card's foot asks once and keeps its place while busy.
    const foot = section.querySelector<HTMLButtonElement>('app-entries-foot button');
    expect(text(foot)).toBe('Show earlier changes');
    foot?.click();
    await fixture.whenStable();
    expect(foot?.getAttribute('aria-busy')).toBe('true');
    // A rail value is described by its refusal, which the form field draws with its sign.
    const customer = section.querySelector('button.wl-prop[aria-label="Customer: None, Required"]');
    expect(describedBy(customer)).toBe('Choose a value for Customer; it is required.');
    expect(section.querySelector('app-form-field .wl-error app-icon')).not.toBeNull();
    // The compact swatches: every colour named by its look, and titled with it.
    const swatches = [
      ...section.querySelectorAll<HTMLInputElement>('app-swatch-group input[type="radio"]'),
    ];
    expect(swatches.map((radio) => radio.labels?.[0]?.getAttribute('title'))).toEqual([
      'Grey dashed ring',
      'Red ring',
      'Amber',
      'Blue',
      'Pink',
      'Teal',
      'Green check',
      'Grey cross',
    ]);
    // A held menu trigger stays bound and opens nothing.
    const held = section.querySelector<HTMLButtonElement>(
      'button[aria-label="More for Epic, held"]',
    );
    expect([held?.getAttribute('aria-disabled'), held?.getAttribute('aria-expanded')]).toEqual([
      'true',
      'false',
    ]);
    held?.click();
    // The keys that open a menu trigger (the CDK trigger reads keyCode) open nothing either; unavailable alone would let them through.
    for (const [key, keyCode] of [
      ['ArrowDown', 40],
      ['Enter', 13],
      [' ', 32],
    ] as const) {
      held?.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true }));
      await fixture.whenStable();
      expect(document.querySelector('[role="menu"]'), key).toBeNull();
    }
    expect(held?.getAttribute('aria-expanded')).toBe('false');
    // Unavailable and described controls, the quiet chip, the counter, the read-only key, the quiet tile.
    const archive = [...section.querySelectorAll('button')].find(
      (node) => text(node) === 'Archive project',
    );
    expect([archive?.getAttribute('aria-disabled'), describedBy(archive ?? null)]).toEqual([
      'true',
      'Save or discard your changes first.',
    ]);
    const boxes = [...section.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(boxes.map((box) => [box.getAttribute('aria-disabled'), describedBy(box)])).toEqual([
      ['true', ''],
      [null, 'Choose at least one type.'],
    ]);
    expect(describedBy(section.querySelector('input[type="radio"][name="sg-show-for"]'))).toBe(
      'Choose at least one type.',
    );
    expect([...section.querySelectorAll('app-chip[data-tone="quiet"]')].map(text)).toEqual([
      'Default for new issues',
      'Retired',
    ]);
    expect(describedBy(section.querySelector('textarea'))).toContain('40 of 200');
    expect(section.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe('LOGISTICS1');
    expect(section.querySelectorAll('app-project-tile.quiet').length).toBe(1);
    // A disclosure whose toggle shows words and a glyph, described by its summary while closed.
    const toggle = section.querySelector('app-disclosure button[aria-expanded]');
    expect([text(toggle), describedBy(toggle)]).toEqual([
      'Can reach Ready for QA from',
      'From In progress, Code review',
    ]);
  });

  it('shows the settings controls’ later states: a switch with a description, a list inside a card with a line under its rows', async () => {
    const { el } = await render('settings');
    const section = el.querySelector(
      'section[aria-labelledby="styleguide-settings-controls"]',
    ) as HTMLElement;
    const required = [...section.querySelectorAll('button[role="switch"]')].find(
      (node) => node.getAttribute('aria-describedby') !== null && !node.closest('app-form-field'),
    );
    expect(
      document
        .getElementById(required?.getAttribute('aria-describedby') ?? '')
        ?.textContent?.trim(),
    ).toBe('Asked when someone clears it. Existing issues are not blocked.');
    const done = section.querySelector('ul[aria-label="Done"]');
    expect(done?.closest('.wl-card')).not.toBeNull();
    expect(
      [...(done?.querySelectorAll('app-chip') ?? [])].map((chip) => chip.textContent?.trim()),
    ).toEqual(['Duplicate', 'Won’t do', 'No repro']);
  });

  it('shows the organisation’s time zone picker: the saved zone with its offset and time, named by its field', async () => {
    const { el } = await render('settings');
    const section = el.querySelector(
      'section[aria-labelledby="styleguide-settings-controls"]',
    ) as HTMLElement;
    const trigger = section.querySelector('app-zone-select button');
    expect(trigger?.querySelector('.drawn')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'UTC GMT+0 07:00',
    );
    // Named by the field's label and the value's words; what the template draws is hidden from the name.
    const [label, value] = (trigger?.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id));
    expect([
      label?.textContent?.trim(),
      value?.querySelector('.drawn')?.getAttribute('aria-hidden'),
      value?.querySelector('.tw\\:sr-only')?.textContent?.trim(),
    ]).toEqual(['Time zone', 'true', 'UTC, GMT+0, 07:00']);
  });

  it('shows the icons milestone 7, the organisation’s settings and the Ideas board added among the others', async () => {
    const { el } = await render('foundations');
    const drawn = [...el.querySelectorAll('[aria-labelledby="styleguide-project-atoms"] app-icon')];
    expect(drawn.length).toBe(2 * 20);
  });

  it('has exactly one h1, and the host class the production build is checked for', async () => {
    const { el } = await render();
    expect([...el.querySelectorAll('h1')].map((h) => h.textContent?.trim())).toEqual([
      'Styleguide',
    ]);
    expect(el.classList).toContain('wl-styleguide');
    const board = (await render('board')).el;
    expect([...board.querySelectorAll('h1')].map((h) => h.textContent?.trim())).toEqual(['Board']);
    expect(board.classList).toContain('wl-styleguide');
  });

  it('the index links every category and draws no part; a category draws only its own sections', async () => {
    const { el, fixture: index } = await render();
    expect([...el.querySelectorAll('nav a')].map((a) => a.getAttribute('href'))).toEqual(
      CATEGORIES.map((each) => `/styleguide/${each.path}`),
    );
    expect(el.querySelectorAll('section').length).toBe(0);
    // Each page goes once read: every render checks every page still there again, and fifteen of them took this test past its 20 s in the whole suite (2026-12-21).
    index.destroy();
    const drawn: string[] = [];
    for (const { path } of CATEGORIES) {
      const { el: page, fixture } = await render(path);
      expect(page.querySelector('a[href="/styleguide"]')?.textContent?.trim()).toBe('Styleguide');
      drawn.push(
        ...[...page.querySelectorAll(':scope > section')].map(
          (section) => section.getAttribute('aria-labelledby') ?? '',
        ),
      );
      fixture.destroy();
    }
    // Each of the one long page's 32 sections, and Connect's, Help's, the support portal's, Customer Service's three (request atoms, request parts, service settings) and For you's strip since, on exactly one category's page.
    expect([drawn.length, new Set(drawn).size]).toEqual([39, 39]);
  });

  it('shows every status glyph with its name, the unknown token as to do', async () => {
    const { el } = await render('foundations');
    const glyphs = [
      ...el.querySelectorAll('[aria-labelledby="styleguide-glyphs"] app-status-glyph svg'),
    ].map((svg) => svg.getAttribute('data-glyph'));
    expect(glyphs).toEqual([
      'st-todo',
      'st-reopened',
      'st-progress',
      'st-review',
      'st-readyqa',
      'st-inqa',
      'st-done',
      'st-closed',
      'st-todo',
    ]);
  });

  it('shows every value label, Unassigned, and the sixteen face looks', async () => {
    const { el } = await render('foundations');
    const section = el.querySelector('[aria-labelledby="styleguide-labels"]');
    const texts = (selector: string) =>
      [...(section?.querySelectorAll(selector) ?? [])].map((node) =>
        node.textContent?.replace(/\s+/g, ' ').trim(),
      );
    expect(texts('app-person-label')).toEqual([
      'Anna K.',
      'Piotr',
      'Jan S.',
      'Tom R.',
      'Jan S. – test account for the maintenance crew and the central warehouse staff',
      'Unassigned',
    ]);
    expect(texts('app-status-label')).toHaveLength(8);
    expect(texts('app-type-label')).toEqual(['Task', 'Bug', 'Epic']);
    expect(texts('app-priority-label')).toEqual([
      'Highest',
      'High',
      'Medium',
      'Low',
      'Lowest',
      'urgent',
    ]);
    const looks = [...(section?.querySelectorAll('.looks app-face svg') ?? [])].map(
      (svg) => `${svg.getAttribute('data-face')}/${svg.getAttribute('data-tone')}`,
    );
    expect(looks).toEqual(
      [1, 2, 3, 4].flatMap((drawing) => [1, 2, 3, 4].map((tone) => `${drawing}/${tone}`)),
    );
  });

  it('shows the type icons, the priorities in both forms, every size, keys and the four faces', async () => {
    const { el } = await render('foundations');
    // In the glyphs section: the property selects further down draw glyphs and chips too.
    const named = (selector: string) =>
      [...el.querySelectorAll(`[aria-labelledby="styleguide-glyphs"] ${selector}`)].map((node) =>
        node.getAttribute('aria-label'),
      );
    expect(named('app-type-icon [role="img"]')).toEqual(['Task', 'Bug', 'Epic', 'Idea', 'Story']);
    // The idea's own glyph (Ideas plan task 1.9); a type it does not know is drawn as a task.
    expect(
      [...el.querySelectorAll('[aria-labelledby="styleguide-glyphs"] app-type-icon svg')].map(
        (svg) => svg.getAttribute('data-icon'),
      ),
    ).toEqual(['task', 'bug', 'epic', 'idea', 'task']);
    expect(named('app-priority-glyph svg[aria-label]')).toEqual([
      'Highest priority',
      'High priority',
    ]);
    expect(
      el.querySelectorAll(
        '[aria-labelledby="styleguide-glyphs"] app-priority-glyph svg[aria-hidden="true"]',
      ).length,
    ).toBe(5);
    expect(named('app-size-chip [role="img"]')).toEqual([
      'Size XS',
      'Size S',
      'Size M',
      'Size L',
      'Size XL',
    ]);
    expect(
      [...el.querySelectorAll('[aria-labelledby="styleguide-glyphs"] app-issue-key')].map(
        (key) => key.textContent,
      ),
    ).toEqual(['FLT-449', 'FLEETOPS10-1234']);
    const faces = [...el.querySelectorAll('[aria-labelledby="styleguide-glyphs"] app-face')];
    expect(faces.map((face) => face.querySelector('svg')?.getAttribute('data-face'))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(faces.slice(0, 4).map((face) => face.getAttribute('aria-label'))).toEqual([
      'Tom R.',
      'Piotr',
      'Anna K.',
      'Jan S.',
    ]);
  });

  it('shows every button variant at every size, and the button states', async () => {
    const { el } = await render('buttons-and-fields');
    const looks = [...el.querySelectorAll('#styleguide-sizes .wl-btn')].map((node) =>
      [...node.classList].filter((name) => name !== 'wl-btn').join(' '),
    );
    expect(looks).toEqual([
      'wl-btn--accent wl-btn--md',
      'wl-btn--ink wl-btn--md',
      'wl-btn--line wl-btn--md',
      'wl-btn--ghost wl-btn--md',
      'wl-btn--accent',
      'wl-btn--ink',
      'wl-btn--line',
      'wl-btn--ghost',
      'wl-btn--accent wl-btn--xl',
      'wl-btn--ink wl-btn--xl',
      'wl-btn--line wl-btn--xl',
      'wl-btn--ghost wl-btn--xl',
    ]);
    expect(button(el, 'Disabled').disabled).toBe(true);
    expect(button(el, 'Saving').getAttribute('aria-busy')).toBe('true');
    expect(button(el, 'Pressed').getAttribute('aria-pressed')).toBe('true');
    expect(button(el, 'Full width').classList).toContain('wl-btn--block');
  });

  it('makes the sample button busy and free again', async () => {
    const { fixture, el } = await render('buttons-and-fields');
    const sample = button(el, 'Create project');
    expect(sample.hasAttribute('aria-busy')).toBe(false);
    button(el, 'Make it busy').click();
    await fixture.whenStable();
    expect([
      sample.getAttribute('aria-busy'),
      button(el, 'Make it busy').getAttribute('aria-pressed'),
    ]).toEqual(['true', 'true']);
  });

  it('shows the link in every tone, on a link and on a button', async () => {
    const { el } = await render('buttons-and-fields');
    expect(
      [...el.querySelectorAll('[aria-labelledby="styleguide-controls"] .wl-link')].map((node) => [
        node.tagName,
        node.className,
      ]),
    ).toEqual([
      ['A', 'wl-link'],
      ['A', 'wl-link wl-link--quiet'],
      ['A', 'wl-link wl-link--quiet wl-link--crumb'],
      ['BUTTON', 'wl-link'],
    ]);
  });

  it('shows the new-project parts: radio tiles named by their headings, a flow, keys in three sizes', async () => {
    const { el } = await render('buttons-and-fields');
    const section = el.querySelector('section:has(#styleguide-new-project)') as HTMLElement;
    const radios = [...section.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(
      radios.map((radio) => [
        radio.checked,
        el.querySelector(`[id="${radio.getAttribute('aria-labelledby')}"]`)?.textContent?.trim(),
      ]),
    ).toEqual([
      [true, 'Software team'],
      [false, 'Simple'],
      [false, 'Done'],
      [false, 'Kann nicht reproduziert werden, Fehlerbeschreibungsunklarheit'],
      [false, 'Rechnungsprüfungsverfahrensbeschleunigung'],
    ]);
    expect(
      [...section.querySelectorAll('app-issue-key')].map((key) => key.getAttribute('data-size')),
    ).toEqual(['xs', 'sm', 'md']);
  });

  it('shows the field in every shape and state, each control named', async () => {
    const { el } = await render('buttons-and-fields');
    const section = el.querySelector('section:has(#styleguide-fields)') as HTMLElement;
    const controls = [...section.querySelectorAll<HTMLInputElement>('.wl-input')];
    const named = controls.map((control) => [
      control.labels?.[0]?.textContent?.replace(/\s+/g, ' ').trim() ??
        control.getAttribute('aria-label'),
      [...control.classList].filter((name) => name !== 'wl-input').join(' '),
      control.disabled,
      control.readOnly,
    ]);
    expect(named).toEqual([
      ['Name', '', false, false],
      ['Key', 'wl-input--mono', false, false],
      ['Description (optional)', '', false, false],
      ['Description, in Markdown', 'wl-input--mono', false, false],
      ['Name', '', false, false],
      ['Key', 'wl-input--mono', false, false],
      ['Search', 'wl-input--pill', false, false],
      ['Disabled', '', true, false],
      ['Read only', '', false, true],
      ['Name', '', false, false],
      ['Name', '', false, false],
    ]);
  });

  it('describes the samples with their hint and error, and gives same-named fields their own ids', async () => {
    const { el } = await render('buttons-and-fields');
    const section = el.querySelector('section:has(#styleguide-fields)') as HTMLElement;
    const controls = [...section.querySelectorAll<HTMLInputElement>('.wl-input')];
    const describe = (control: HTMLInputElement) =>
      (control.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .filter(Boolean)
        .map((id) => section.querySelector(`#${id}`)?.textContent?.trim());
    expect(controls.slice(4, 6).map(describe)).toEqual([
      ['Give the project a name of up to 100 characters.'],
      [
        '2 to 10 capital letters and digits, starting with a letter.',
        'This key is already used by another project.',
      ],
    ]);
    expect(controls.slice(4, 6).map((control) => control.getAttribute('aria-invalid'))).toEqual([
      'true',
      'true',
    ]);
    const ids = controls.map((control) => control.id).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('replays the enter and exit motion on a sample', async () => {
    const { fixture, el } = await render('foundations');
    const toggle = button(el, 'Show the sample');
    const sample = () => el.querySelector('p.sample')?.textContent?.trim() ?? null;
    expect([sample(), toggle.getAttribute('aria-pressed')]).toEqual([null, 'false']);
    toggle.click();
    await fixture.whenStable();
    expect([sample(), toggle.getAttribute('aria-pressed')]).toEqual([
      'A part that enters and leaves',
      'true',
    ]);
    toggle.click();
    await fixture.whenStable();
    expect(sample()).toBeNull();
  });

  it('shows the toast in both tones without a session, and dismisses it', async () => {
    const { fixture, el } = await render('foundations');
    const toast = () =>
      [...el.querySelectorAll('app-toasts [role]')].map((node) => [
        node.getAttribute('role'),
        node.querySelector('p')?.textContent?.trim(),
      ]);
    button(el, 'Show a failure').click();
    await fixture.whenStable();
    expect(toast()).toEqual([['alert', 'Your change was not saved. Try again.']]);
    button(el, 'Show a confirmation').click();
    await fixture.whenStable();
    expect(toast()).toEqual([['status', 'FLT-449 moved to Done.']]);
    button(el, 'Show a move with Undo').click();
    await fixture.whenStable();
    expect(toast()).toEqual([['status', 'Moved DSP-214 to Review.']]);
    button(el.querySelector('app-toasts') as HTMLElement, 'Undo').click();
    await fixture.whenStable();
    expect(toast()).toEqual([['status', 'Moved DSP-214 back to In progress.']]);
    button(el, 'Show a reorder with Undo').click();
    await fixture.whenStable();
    expect(toast()).toEqual([['status', 'Moved DSP-214 above DSP-209.']]);
    button(el.querySelector('app-toasts') as HTMLElement, 'Undo').click();
    await fixture.whenStable();
    expect(toast()).toEqual([['status', 'Moved DSP-214 back below DSP-211.']]);
    button(el, 'Show a move with no way back').click();
    await fixture.whenStable();
    expect(toast()).toEqual([
      ['status', 'Moved DSP-214 to Closed. The workflow does not lead back to Review.'],
    ]);
    expect(el.querySelector('app-toasts')?.textContent).not.toContain('Undo');
    button(el, 'Show a refused Undo').click();
    await fixture.whenStable();
    expect(toast()).toEqual([
      [
        'alert',
        'DSP-214 was not put back: it was edited meanwhile, and Undo never overwrites a change. The board was loaded again.',
      ],
    ]);
    // The toast's own Dismiss: the issue parts' conflict banner has one too.
    button(el.querySelector('app-toasts') as HTMLElement, 'Dismiss').click();
    await fixture.whenStable();
    expect(toast()).toEqual([]);
  });

  it('switches the theme through the theme service', async () => {
    const { fixture, el } = await render();
    const dark = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
      (radio) => radio.closest('label')?.textContent?.trim() === 'Dark',
    );
    dark?.click();
    await fixture.whenStable();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('links every page-level sample and shows the list, the split and the skeleton', async () => {
    const { el } = await render('layout-and-shell');
    const links = [...el.querySelectorAll('a[href^="/styleguide/pages/"]')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toEqual([
      '/styleguide/pages/header',
      '/styleguide/pages/loading',
      '/styleguide/pages/failed',
      '/styleguide/pages/retrying',
      '/styleguide/pages/missing',
      '/styleguide/pages/empty',
      '/styleguide/pages/empty-member',
      '/styleguide/pages/empty-filtered',
      '/styleguide/pages/stage',
      '/styleguide/pages/failed-framed',
      '/styleguide/pages/missing-framed',
    ]);
    expect([
      // The page layout's sample list, not the issue parts', the link parts', the planning parts', the board parts', the deleted issues' or For you's rows.
      [...el.querySelectorAll('.wl-list > .wl-row a.wl-row-link')].filter(
        (link) =>
          !link.closest(
            'app-issue-parts, app-link-parts, app-planning-parts, app-board-parts, app-deleted-parts, app-for-you-parts',
          ),
      ).length,
      [...el.querySelectorAll('app-split > [main], app-split > [aside]')].length,
      [...el.querySelectorAll('.wl-skeleton')].every((node) =>
        node.closest('[aria-hidden="true"]'),
      ),
    ]).toEqual([3, 2, true]);
  });

  it('shows the board parts: the key cap, the toggle pill off and on, the since-line, the cards in their states (one read-only) and with labels, a column, an empty one and one refusing a card, the folded Done column lit and refusing, the done panel, and the copy parts', async () => {
    const { el } = await render('board');
    const section = el.querySelector('section[aria-labelledby="styleguide-board"]') as HTMLElement;
    const text = section.textContent?.replace(/\s+/g, ' ') ?? '';
    expect([
      section.querySelector('h2')?.textContent?.trim(),
      section.querySelector('app-key-cap')?.textContent?.trim(),
      [...section.querySelectorAll('app-filter-pill button[aria-pressed]')].map((pill) =>
        pill.getAttribute('aria-pressed'),
      ),
      text.includes('Changed since your last visit,'),
      section.querySelectorAll('ul.cards app-board-card').length,
      section.querySelectorAll('ul.cards app-board-card app-label-chips').length,
      section.querySelectorAll('ul.cards app-board-handle').length,
      section.querySelectorAll('app-board-column').length,
      section.querySelectorAll('app-board-column.refused').length,
      [...section.querySelectorAll('app-board-done-rail[data-lane]')].map((rail) =>
        ['wl-lit', 'refused'].filter((name) => rail.classList.contains(name)).join(' '),
      ),
      text.includes('The workflow does not go here from Reopened.'),
      section.querySelectorAll('app-board-done-panel li[data-key]').length,
      // The stuck chip's short form only (code-and-releases design, "The board").
      text.includes('4 days here') && !text.includes('4 days here, usually'),
      text.includes('usually under a day'),
      text.includes('wilco moved this to Sprint 15'),
      section.querySelectorAll('app-code-block').length,
    ]).toEqual([
      'Board',
      'J',
      ['false', 'true'],
      true,
      // The cards, the labelled cards and the epic cards (with the three that carry a tag and blockers or their twin), and the two live updates' cards with a who-tag.
      6 + 6 + 9 + 2,
      6 + 5,
      5,
      5,
      1,
      ['', 'wl-lit', 'refused'],
      true,
      3,
      true,
      true,
      true,
      1,
    ]);
  });

  it('shows the project list atoms with their edge data', async () => {
    const { el } = await render('foundations');
    const text = (node: Element | null | undefined) =>
      node?.textContent?.replace(/\s+/g, ' ').trim();
    const section = el.querySelector('[aria-labelledby="styleguide-project-atoms"]');
    expect([...(section?.querySelectorAll('app-chip') ?? [])].map((chip) => text(chip))).toEqual([
      'Template',
      'Development only',
      '1 assigned to you',
      '3 assigned to you',
      '99+ assigned to you',
    ]);
    expect(
      [...(section?.querySelectorAll('app-project-tile text') ?? [])].map((key) => text(key)),
    ).toContain('FLEETOPS10');
    const strips = [...(section?.querySelectorAll('app-activity-strip') ?? [])].map((strip) =>
      text(document.getElementById(strip.getAttribute('aria-labelledby') ?? '')),
    );
    expect(strips).toEqual([
      'Active on 11 of the last 14 days',
      'No activity in the last 14 days',
      'Active on 3 of the last 14 days',
      'Active on 5 of the last 14 days',
      'Changed on Mon 16 Nov, Wed 18 Nov, Fri 20 Nov',
      'Changed on 6 of 9 days',
      'No changes in these days',
      'Changed on Thu 12 Nov, Mon 16 Nov, Thu 19 Nov, Mon 23 Nov',
    ]);
    expect(
      [...(section?.querySelectorAll('app-changed-mark svg') ?? [])].map((mark) =>
        mark.getAttribute('aria-label'),
      ),
    ).toEqual(['Changed since your last visit', 'Changed since your last visit']);
    expect(
      [...(section?.querySelectorAll('app-face-stack') ?? [])].map((stack) =>
        stack.getAttribute('aria-label'),
      ),
    ).toEqual([
      null,
      'Recently active: Tom R.',
      'Recently active: Tom R., Piotr',
      'Recently active: Tom R., Piotr, Anna K.',
      'Recently active: Tom R., Piotr, Anna K.',
    ]);
    expect([...(section?.querySelectorAll('time') ?? [])].map((time) => text(time))).toEqual([
      'Today, 14:35',
      'Yesterday',
      'Mon 16 Nov',
      '10 Nov',
      '16 Nov 2025',
    ]);
  });

  it('shows the shared controls of milestone 5 in their states, and asks a confirm question', async () => {
    const { fixture, el } = await render('controls');
    const section = el.querySelector('[aria-labelledby="styleguide-shared-controls"]');
    const boxes = [
      ...(section?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? []),
    ].filter((box) => !box.closest('app-field-group'));
    expect(
      boxes.map((box) => [box.labels?.[0]?.textContent?.trim(), box.checked, box.disabled]),
    ).toEqual([
      ['Operations', false, false],
      ['Fleet', true, false],
      ['Desk', false, true],
      ['Platform', true, true],
    ]);
    // The radio atom in a field group, and the group described by its error.
    const groups = [...(section?.querySelectorAll('app-field-group fieldset') ?? [])];
    expect(
      groups.map((group) => [
        group.querySelector('legend')?.textContent?.trim(),
        [...group.querySelectorAll<HTMLInputElement>('input.wl-radio')].map((r) => r.checked),
        document
          .getElementById(group.getAttribute('aria-describedby') ?? '')
          ?.textContent?.trim() ?? null,
      ]),
    ).toEqual([
      ['Projects', [true, false], null],
      ['Projects, refused', [false, true], 'Choose at least one project.'],
    ]);
    expect(section?.querySelectorAll('.wl-btn--danger')).toHaveLength(3);
    expect(
      [...(section?.querySelectorAll('app-disclosure button') ?? [])].map((b) =>
        b.getAttribute('aria-expanded'),
      ),
    ).toEqual(['false', 'true', 'false']);
    button(el, 'Ask to revoke').click();
    await fixture.whenStable();
    const cancel = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (b) => b.textContent?.trim() === 'Cancel',
    );
    cancel?.click();
    await fixture.whenStable();
    expect(el.querySelector('#styleguide-answer')?.textContent?.trim()).toBe('Last answer: cancel');
    expect(
      [...(section?.querySelectorAll('[role="tablist"]') ?? [])].map((list) =>
        list.getAttribute('aria-label'),
      ),
    ).toEqual(['Assistant', 'Show']);
    expect(
      [...(section?.querySelectorAll('app-select button') ?? [])].map((b) => b.textContent?.trim()),
    ).toEqual(['In 90 days', 'Owner']);
    expect(
      [...(section?.querySelectorAll('[role="region"]') ?? [])].map((region) =>
        region.getAttribute('aria-label'),
      ),
    ).toEqual(['Short command', 'Claude Code command', 'Codex config']);
    expect(
      [...(section?.querySelectorAll('time') ?? [])].map((time) => time.textContent?.trim()),
    ).toEqual([
      'just now',
      '2 minutes ago',
      '3 hours ago',
      'yesterday',
      '12 Nov',
      'in 5 hours',
      'in 3 days',
      'in 90 days',
    ]);
  });
});
