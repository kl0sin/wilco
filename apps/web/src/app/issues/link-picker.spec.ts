import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { IssueLink, IssueListItem, LinkAs, ProjectListItem } from '@wilco/contracts';
import type { RecentIssue } from '../commands/recent-issues';
import { LinkPicker } from './link-picker';
import { fleetIssue, issueLink, listItem, listedProject, status } from './testing';

const THIS = { id: '019aa0c0-0000-7000-8002-000000000214', key: 'DSP-214' };
const DISPATCH = listedProject('DSP', 'Dispatch');
const DEPOT = listedProject('DPF', 'Depot floor');
const ARCHIVE = listedProject('ARC', 'Old routes', { archivedAt: '2026-11-01T08:00:00.000Z' });
const READ_ONLY = listedProject('RDO', 'Yard', { role: 'Viewer' });
const PROJECTS = [DISPATCH, DEPOT, ARCHIVE, READ_ONLY];

const result = (key: string, title = `Keep the arrival window of ${key}`): IssueListItem =>
  listItem(fleetIssue({ key, projectKey: key.slice(0, key.indexOf('-')), title }));
const recent = (key: string): RecentIssue => {
  const { name, color, category } = status('In progress');
  return { key, title: `Recently opened ${key}`, status: { name, color, category } };
};

@Component({
  imports: [LinkPicker],
  template: `@if (open()) {
    <app-link-picker
      [issue]="issue"
      [links]="links()"
      [projects]="projects()"
      [recent]="recent()"
      [results]="results()"
      [searching]="searching()"
      [busy]="busy()"
      [note]="note()"
      [(wording)]="wording"
      (query)="typed($event)"
      (pick)="picks.push($event)"
      (dismiss)="closes.push(true)"
    />
  }`,
})
class Host {
  readonly issue = THIS;
  readonly open = signal(true);
  readonly links = signal<readonly IssueLink[]>([]);
  readonly projects = signal<readonly ProjectListItem[] | null>(PROJECTS);
  readonly recent = signal<readonly RecentIssue[]>([]);
  readonly results = signal<readonly IssueListItem[] | null>(null);
  readonly searching = signal(false);
  readonly busy = signal(false);
  readonly note = signal<string | null>(null);
  readonly wording = signal<LinkAs>('blocked_by');
  readonly queries: string[] = [];
  readonly picks: { as: LinkAs; key: string }[] = [];
  readonly closes: true[] = [];
  readonly picker = viewChild(LinkPicker);
  /** As the page's LinkSearch does: searching from the call on. */
  searchOnQuery = false;

  typed(text: string): void {
    this.queries.push(text);
    if (this.searchOnQuery) this.searching.set(true);
  }
}

async function render(set: (host: Host) => void = () => undefined) {
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  set(host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = () => el.querySelector<HTMLInputElement>('input[role="combobox"]');
  const listbox = () => el.querySelector<HTMLElement>('[role="listbox"]');
  const options = () => [...el.querySelectorAll<HTMLElement>('[role="option"]')];
  const keys = () =>
    options().map((option) =>
      option.querySelector('app-issue-key')?.textContent?.replace(/\s+/g, ''),
    );
  const reasons = () =>
    options().map((option) => option.querySelector('.reason')?.textContent?.trim() ?? null);
  const note = () => el.querySelector('.note')?.textContent?.trim() ?? '';
  const active = () => {
    const id = field()?.getAttribute('aria-activedescendant');
    return id
      ? el.querySelector(`[id="${id}"] app-issue-key`)?.textContent?.replace(/\s+/g, '')
      : null;
  };
  const press = async (key: string) => {
    field()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await fixture.whenStable();
  };
  const type = async (text: string) => {
    const input = field();
    if (!input) throw new Error('No field');
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  };
  const settle = () => fixture.whenStable();
  return {
    fixture,
    host,
    el,
    field,
    listbox,
    options,
    keys,
    reasons,
    note,
    active,
    press,
    type,
    settle,
  };
}

describe('LinkPicker', () => {
  it('shows the first four recent issues with nothing typed', async () => {
    const { keys, reasons } = await render((host) =>
      host.recent.set(['DSP-1', 'DSP-2', 'DSP-3', 'DSP-4', 'DSP-5'].map(recent)),
    );
    expect(keys()).toEqual(['DSP-1', 'DSP-2', 'DSP-3', 'DSP-4']);
    expect(reasons()).toEqual([null, null, null, null]);
  });

  it('emits the text on each input', async () => {
    const { host, type } = await render();
    await type('ro');
    await type('route');
    expect(host.queries).toEqual(['ro', 'route']);
  });

  it('drops a result of a project the person does not see, and keeps it unmarked while the list is unknown', async () => {
    const results = [result('DSP-201'), result('XYZ-9')];
    const known = await render((host) => host.results.set(results));
    expect(known.keys()).toEqual(['DSP-201']);
    TestBed.resetTestingModule();
    const unknown = await render((host) => {
      host.results.set([result('XYZ-9'), result('ARC-3'), result('DSP-214')]);
      host.projects.set(null);
    });
    expect(unknown.keys()).toEqual(['XYZ-9', 'ARC-3', 'DSP-214']);
    expect(unknown.reasons()).toEqual([null, null, 'This issue']);
  });

  it('marks what cannot be linked with its reason, after what can', async () => {
    const { keys, reasons, options } = await render((host) => {
      host.links.set([issueLink('DSP-212', 'blocks')]);
      host.results.set(
        ['DSP-214', 'DSP-212', 'ARC-3', 'RDO-4', 'DPF-41'].map((key) => result(key)),
      );
    });
    expect(keys()).toEqual(['DPF-41', 'DSP-214', 'DSP-212', 'ARC-3', 'RDO-4']);
    expect(reasons()).toEqual([
      null,
      'This issue',
      'Already linked: blocks',
      'Its project is archived',
      'You can only read it',
    ]);
    expect(options().map((option) => option.getAttribute('aria-disabled'))).toEqual([
      null,
      'true',
      'true',
      'true',
      'true',
    ]);
  });

  it('moves the active option with ↓ and ↑, wrapping, and links it with Enter', async () => {
    const { host, active, press, settle } = await render((host) =>
      host.results.set(['DSP-201', 'DSP-243', 'DPF-41'].map((key) => result(key))),
    );
    expect(active()).toBe('DSP-201');
    await press('ArrowDown');
    expect(active()).toBe('DSP-243');
    await press('ArrowUp');
    await press('ArrowUp');
    expect(active()).toBe('DPF-41');
    await press('ArrowDown');
    expect(active()).toBe('DSP-201');
    host.wording.set('relates');
    await settle();
    await press('Enter');
    expect(host.picks).toEqual([{ as: 'relates', key: 'DSP-201' }]);
  });

  it('marks the active option as selected', async () => {
    const { options, press } = await render((host) =>
      host.results.set(['DSP-201', 'DSP-243'].map((key) => result(key))),
    );
    await press('ArrowDown');
    expect(options().map((option) => option.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
    ]);
  });

  it('keeps the active option when the same options are read again (a live read of the links), and goes back to the first for new ones (night CI 2026-12-11)', async () => {
    const { host, active, press, settle } = await render((host) =>
      host.results.set(['DSP-201', 'DSP-243', 'DPF-41'].map((key) => result(key))),
    );
    await press('ArrowDown');
    expect(active()).toBe('DSP-243');
    host.links.set([]);
    host.projects.set([...PROJECTS]);
    await settle();
    expect(active()).toBe('DSP-243');
    host.results.set(['DSP-201', 'DPF-41'].map((key) => result(key)));
    await settle();
    expect(active()).toBe('DSP-201');
  });

  it('goes back to the first option on typing, so a held Enter links the option highlighted even when the search answers the same options (review 2026-12-12)', async () => {
    const { host, active, press, type, settle } = await render((host) => {
      host.results.set(['DSP-201', 'DSP-243', 'DPF-41'].map((key) => result(key)));
      host.searchOnQuery = true;
    });
    await press('ArrowDown');
    expect(active()).toBe('DSP-243');
    await type('DSP-2');
    expect(active()).toBe('DSP-201');
    await press('Enter');
    host.results.set(['DSP-201', 'DSP-243', 'DPF-41'].map((key) => result(key)));
    host.searching.set(false);
    await settle();
    expect([host.picks, active()]).toEqual([[{ as: 'blocked_by', key: 'DSP-201' }], 'DSP-201']);
  });

  it('links an option on a click', async () => {
    const { host, options, settle } = await render((host) =>
      host.results.set(['DSP-201', 'DSP-243'].map((key) => result(key))),
    );
    options()[1]?.click();
    await settle();
    expect(host.picks).toEqual([{ as: 'blocked_by', key: 'DSP-243' }]);
  });

  it('holds Enter while the search is on its way and acts on the first option of its answer', async () => {
    const { host, press, settle } = await render((host) => {
      host.results.set([result('DSP-9')]);
      host.searching.set(true);
    });
    await press('Enter');
    expect(host.picks).toEqual([]);
    host.results.set([result('DSP-21'), result('DSP-210')]);
    host.searching.set(false);
    await settle();
    expect(host.picks).toEqual([{ as: 'blocked_by', key: 'DSP-21' }]);
  });

  it('holds an Enter pressed before the search the text asked for is drawn', async () => {
    const { host, field, settle } = await render((host) => {
      host.results.set([result('DSP-201')]);
      host.searchOnQuery = true;
    });
    const input = field();
    if (!input) throw new Error('No field');
    input.value = 'DSP-21';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await settle();
    expect(host.picks).toEqual([]);
    host.results.set([result('DSP-21'), result('DSP-210')]);
    host.searching.set(false);
    await settle();
    expect(host.picks).toEqual([{ as: 'blocked_by', key: 'DSP-21' }]);
  });

  it('forgets a held Enter when the text changes', async () => {
    const { host, press, type, settle } = await render((host) => host.searching.set(true));
    await press('Enter');
    await type('rou');
    host.results.set([result('DSP-201')]);
    host.searching.set(false);
    await settle();
    expect(host.picks).toEqual([]);
  });

  it('says the reason of a refused option on Enter and sends nothing', async () => {
    const { host, note, press } = await render((host) => host.results.set([result('DSP-214')]));
    await press('Enter');
    expect(note()).toBe('DSP-214: this issue.');
    expect(host.picks).toEqual([]);
  });

  it('says a click on a refused option the same way', async () => {
    const { host, note, options, settle } = await render((host) => {
      host.links.set([issueLink('DSP-212', 'duplicated_by')]);
      host.results.set([result('DSP-212')]);
    });
    options()[0]?.click();
    await settle();
    expect(note()).toBe('DSP-212: already linked: duplicated by.');
    expect(host.picks).toEqual([]);
  });

  it('shows the page note, and says nothing matches an empty answer', async () => {
    const { host, note, settle, type, el } = await render();
    expect(el.querySelector('.note')?.getAttribute('aria-live')).toBe('polite');
    await type('zzq');
    host.results.set([]);
    await settle();
    expect(note()).toBe('Nothing matches “zzq”.');
    host.note.set('There is no such issue, or you cannot see it.');
    await settle();
    expect(note()).toBe('There is no such issue, or you cannot see it.');
  });

  it('hides the page note while typing, and shows the same sentence again once the page has cleared it', async () => {
    const refused = 'You cannot change both of these issues.';
    const { host, note, settle, type } = await render((host) => host.note.set(refused));
    expect(note()).toBe(refused);
    await type('DPF-4');
    expect(note()).toBe('');
    host.note.set(null);
    await settle();
    host.note.set(refused);
    await settle();
    expect(note()).toBe(refused);
  });

  it('empties its field on clear(), for the next link', async () => {
    const { host, field, type, settle } = await render();
    await type('route');
    host.picker()?.clear();
    await settle();
    expect(field()?.value).toBe('');
  });

  it('clears the text with Escape, then closes', async () => {
    const { host, field, press, type } = await render();
    await type('route');
    await press('Escape');
    expect(field()?.value).toBe('');
    expect(host.queries.at(-1)).toBe('');
    expect(host.closes).toEqual([]);
    await press('Escape');
    expect(host.closes).toEqual([true]);
  });

  it('empties the field on Escape even before the typed text was drawn (flow fix review I3)', async () => {
    const { host, field, settle } = await render();
    const input = field()!;
    // Typed (a paste, a fast last key) and Escape at once: the binding still holds the "" it last drew.
    input.value = 'NKQ-21';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await settle();
    expect([field()?.value, host.queries.at(-1), host.closes]).toEqual(['', '', []]);
  });

  it('draws the wordings as one radio group in the prototype order, the chosen one checked', async () => {
    const { el, host, settle } = await render((host) => host.wording.set('blocks'));
    const radios = [...el.querySelectorAll<HTMLInputElement>('fieldset input')];
    expect(el.querySelector('fieldset')?.classList).toContain('wl-choice');
    expect(el.querySelector('legend')?.textContent?.trim()).toBe('This issue');
    expect(radios.map((radio) => radio.closest('label')?.textContent?.trim())).toEqual([
      'is blocked by',
      'blocks',
      'relates to',
      'duplicates',
      'is duplicated by',
    ]);
    // Never the delivers wordings: work is attached from the idea's Delivered by (Ideas plan call 5).
    expect(el.querySelector('fieldset')?.textContent).not.toMatch(
      /delivers the idea|is delivered by/,
    );
    expect(radios.every((radio) => radio.type === 'radio')).toBe(true);
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
    expect(radios.map((radio) => radio.checked)).toEqual([false, true, false, false, false]);
    const label = radios[3]?.closest('label');
    expect(label?.classList).toContain('wl-btn');
    radios[3]?.click();
    await settle();
    expect(host.wording()).toBe('duplicates');
  });

  it('keeps the caret in the field when a wording is pressed with the pointer, so the key typed next is found (flow scan 2026-12-18)', async () => {
    const { el, host, field, settle } = await render();
    await settle();
    field()!.focus();
    const label = el.querySelectorAll<HTMLInputElement>('fieldset input')[2]!.closest('label')!;
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1 });
    label.dispatchEvent(down);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    label.dispatchEvent(click);
    await settle();
    expect([
      down.defaultPrevented,
      host.wording(),
      document.activeElement === field(),
      el.querySelectorAll<HTMLInputElement>('fieldset input')[2]!.checked,
    ]).toEqual([true, 'relates', true, true]);
  });

  it('leaves the arrow keys in the radio group: a wording chosen by the keyboard keeps focus on it', async () => {
    const { el, host, settle } = await render();
    const radio = el.querySelectorAll<HTMLInputElement>('fieldset input')[1]!;
    radio.focus();
    // As the browser moves the choice with an arrow: a click on the radio itself, no point named.
    radio.click();
    await settle();
    expect([host.wording(), document.activeElement === radio]).toEqual(['blocks', true]);
  });

  it('keeps the last wording for the next opening', async () => {
    const { el, host, settle } = await render();
    el.querySelectorAll<HTMLInputElement>('fieldset input')[2]?.click();
    host.open.set(false);
    await settle();
    host.open.set(true);
    await settle();
    const radios = [...el.querySelectorAll<HTMLInputElement>('fieldset input')];
    expect(radios.map((radio) => radio.checked)).toEqual([false, false, true, false, false]);
  });

  it('names the field and wires it as a combobox of the list', async () => {
    const { field, listbox, host, settle } = await render((host) =>
      host.results.set([result('DSP-201')]),
    );
    const input = field();
    expect(input?.getAttribute('aria-label')).toBe('Find an issue to link');
    expect(input?.getAttribute('placeholder')).toBe('Find an issue by key or title');
    expect(input?.getAttribute('aria-autocomplete')).toBe('list');
    expect(input?.getAttribute('aria-controls')).toBe(listbox()?.id);
    expect(input?.getAttribute('aria-expanded')).toBe('true');
    expect(listbox()?.getAttribute('aria-label')).toBe('Issues');
    host.results.set([]);
    await settle();
    expect(input?.getAttribute('aria-expanded')).toBe('false');
    expect(input?.getAttribute('aria-activedescendant')).toBeNull();
  });

  it('is busy while a link is on its way, and ignores Enter and clicks then', async () => {
    const { host, listbox, options, press, settle } = await render((host) => {
      host.results.set([result('DSP-201')]);
      host.busy.set(true);
    });
    expect(listbox()?.getAttribute('aria-busy')).toBe('true');
    await press('Enter');
    options()[0]?.click();
    await settle();
    expect(host.picks).toEqual([]);
  });

  it('moves focus to its field', async () => {
    const { host, field } = await render();
    host.picker()?.focusField();
    expect(document.activeElement).toBe(field());
  });

  it('hides the key hints from screen readers', async () => {
    const { el } = await render();
    expect(el.querySelector('.hints')?.getAttribute('aria-hidden')).toBe('true');
  });
});
