import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PersonRef } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { MentionDirectory } from './description-editor';
import {
  MentionPicker,
  matchesName,
  mentionChoices,
  stillNaming,
  type MentionChoices,
} from './mention-picker';

const person = (n: number, name: string): PersonRef => ({
  id: `019aa0c0-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`,
  name,
  image: null,
});
const ANNA = person(1, 'Anna K.');
const PIOTR = person(2, 'Piotr');
const JAN = person(3, 'Jan S.');
const TOM = person(4, 'Tom R.');
const MAJA = person(5, 'Maja W.');
const OLEK = person(6, 'Olek B.');
const EWA = person(7, 'Ewa N.');
const ZOE = person(8, 'Zoë Ólafsdóttir');
const user = (ref: PersonRef, disabledAt: string | null = null) => ({ ...ref, disabledAt });

describe('who the @ picker offers', () => {
  it('narrows by the start of any word, case and accents ignored', () => {
    expect([
      matchesName('Anna K.', 'an'),
      matchesName('Anna K.', 'K'),
      matchesName('Anna K.', 'nna'),
      matchesName('Anna K.', 'anna k'),
      matchesName('Zoë Ólafsdóttir', 'zoe olaf'),
      matchesName('Zoë Ólafsdóttir', 'OLAFSDOTT'),
      matchesName('Piotr', ''),
    ]).toEqual([true, true, false, true, true, true, true]);
  });

  it('offers the readers who match, the assignee and the writers first in that order, then by name', () => {
    const readers = [TOM, PIOTR, ANNA, MAJA, JAN, EWA];
    expect(mentionChoices('', readers, [JAN.id, MAJA.id], []).offered).toEqual([
      JAN,
      MAJA,
      ANNA,
      EWA,
      PIOTR,
      TOM,
    ]);
    expect(mentionChoices('a', readers, [JAN.id], []).offered).toEqual([ANNA]);
    expect(mentionChoices('m', readers, [], []).offered).toEqual([MAJA]);
  });

  it('names at most two matching people who cannot read the project, never offers them, and never names a disabled person or anyone for an empty query', () => {
    const everyone = [
      user(ANNA),
      user(OLEK),
      user(person(9, 'Olga P.')),
      user(person(10, 'Oliwia T.')),
      user(person(11, 'Ola Z.'), '2026-11-01T00:00:00.000Z'),
    ];
    expect(mentionChoices('ol', [ANNA], [], everyone)).toEqual<MentionChoices>({
      offered: [],
      named: ['Olek B.', 'Olga P.'],
    });
    expect(mentionChoices('', [ANNA], [], everyone).named).toEqual([]);
    expect(mentionChoices('anna', [ANNA], [], everyone)).toEqual({ offered: [ANNA], named: [] });
  });

  it('stays open through a space while the words still name a reader, and closes at a space after a name that matches nobody', () => {
    const readers = [ANNA, ZOE];
    expect([
      stillNaming('anna', readers),
      stillNaming('anna ', readers),
      stillNaming('anna k', readers),
      stillNaming('zoe olaf', readers),
      stillNaming('xy', readers),
      stillNaming('xy ', readers),
      stillNaming('anna k. said ', readers),
      stillNaming(' anna', readers),
    ]).toEqual([true, true, true, true, true, false, false, false]);
  });
});

describe('the organisation’s people for the picker', () => {
  it('reads GET /users once in the app session, and again on the next @ after a failure', async () => {
    const reply: Reply[] = [
      'offline',
      {
        status: 200,
        body: [user(ANNA), user(OLEK)].map((each) => ({
          ...each,
          avatar: null,
          organisationRole: 'Member',
        })),
      },
    ];
    const server = fakeServer({ 'GET /users': reply });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    const directory = TestBed.inject(MentionDirectory);
    await directory.ask();
    expect(directory.people()).toEqual([]);
    await directory.ask();
    expect(directory.people().map((each) => each.name)).toEqual(['Anna K.', 'Olek B.']);
    await Promise.all([directory.ask(), directory.ask()]);
    expect(server.calls.map((call) => call.path)).toEqual(['/users', '/users']);
  });
});

@Component({
  imports: [MentionPicker],
  template: `<app-mention-picker
    [project]="'Dispatch'"
    [ids]="'wl-mention-spec'"
    [choices]="choices()"
    [chosen]="chosen()"
    (chose)="taken.push($event.name)"
  />`,
})
class Host {
  readonly choices = signal<MentionChoices>({ offered: [ANNA, PIOTR], named: [] });
  readonly chosen = signal(0);
  readonly taken: string[] = [];
}

describe('the @ picker’s panel', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();

  it('is the app’s menu panel with the readers in a named list, the chosen one selected, and no focus taken from the text', async () => {
    const { fixture, el } = await render();
    const panel = el.querySelector('app-mention-picker')!;
    const list = panel.querySelector('[role="listbox"]')!;
    const options = [...panel.querySelectorAll('[role="option"]')];
    expect([
      panel.classList.contains('wl-mention-picker'),
      panel.classList.contains('wl-menu-panel'),
      text(document.getElementById(list.getAttribute('aria-labelledby')!)),
      options.map((option) => [text(option), option.getAttribute('aria-selected')]),
      // No Tab stop: the list is out of the Tab order (-1), where Chrome would make a scrolling box one.
      panel.querySelectorAll('[tabindex]:not([tabindex="-1"]), button, input').length,
      list.getAttribute('tabindex'),
    ]).toEqual([
      true,
      true,
      'People who can read Dispatch',
      [
        ['Anna K.', 'true'],
        ['Piotr', 'false'],
      ],
      0,
      '-1',
    ]);
    fixture.componentInstance.chosen.set(1);
    await fixture.whenStable();
    expect(options.map((option) => option.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
    ]);
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    options[1]!.dispatchEvent(press);
    expect([press.defaultPrevented, fixture.componentInstance.taken]).toEqual([true, ['Piotr']]);
  });

  it('names the people not offered on quiet lines, and says when nobody by that name can read the project', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.choices.set({ offered: [], named: ['Olek B.', 'Olga P.'] });
    await fixture.whenStable();
    expect([
      el.querySelector('[role="listbox"]'),
      [...el.querySelectorAll('.quiet')].map(text),
    ]).toEqual([
      null,
      [
        'Nobody by that name can read Dispatch.',
        'Olek B. cannot open Dispatch and is not offered.',
        'Olga P. cannot open Dispatch and is not offered.',
      ],
    ]);
  });
});
