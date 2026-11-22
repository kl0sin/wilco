import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ThemeService } from '../theme/theme.service';
import { Styleguide } from './styleguide';

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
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
  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    localStorage.clear();
  });

  it('shows the issue parts as they are: status controls, four rails, the move panel on demand, the banner and the issue rows', async () => {
    const { el, fixture } = await render();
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
    ]).toEqual([3, 4, null, null, 5, true]);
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

  it('has exactly one h1, and the host class the production build is checked for', async () => {
    const { el } = await render();
    expect([...el.querySelectorAll('h1')].map((h) => h.textContent?.trim())).toEqual([
      'Styleguide',
    ]);
    expect(el.classList).toContain('wl-styleguide');
  });

  it('shows every status glyph with its name, the unknown token as to do', async () => {
    const { el } = await render();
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
    const { el } = await render();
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
    const { el } = await render();
    // In the glyphs section: the property selects further down draw glyphs and chips too.
    const named = (selector: string) =>
      [...el.querySelectorAll(`[aria-labelledby="styleguide-glyphs"] ${selector}`)].map((node) =>
        node.getAttribute('aria-label'),
      );
    expect(named('app-type-icon [role="img"]')).toEqual(['Task', 'Bug', 'Epic', 'Story']);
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
    const { el } = await render();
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
    const { fixture, el } = await render();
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
    const { el } = await render();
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
    const { el } = await render();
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
    const { el } = await render();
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
    const { el } = await render();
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
    const { fixture, el } = await render();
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
    const { fixture, el } = await render();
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
    const { el } = await render();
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
      '/styleguide/pages/stage',
      '/styleguide/pages/failed-framed',
      '/styleguide/pages/missing-framed',
    ]);
    expect([
      // The page layout's sample list, not the issue parts' rows.
      [...el.querySelectorAll('.wl-list > .wl-row a.wl-row-link')].filter(
        (link) => !link.closest('app-issue-parts'),
      ).length,
      [...el.querySelectorAll('app-split > [main], app-split > [aside]')].length,
      [...el.querySelectorAll('.wl-skeleton')].every((node) =>
        node.closest('[aria-hidden="true"]'),
      ),
    ]).toEqual([3, 2, true]);
  });

  it('shows the project list atoms with their edge data', async () => {
    const { el } = await render();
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
    ]);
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
    const { fixture, el } = await render();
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
