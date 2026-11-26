import { TestBed } from '@angular/core/testing';
import type { EpicRef } from '@wilco/contracts';
import { ParentProperty } from './parent-property';
import { HANDOVER, OFFLINE } from './testing';

async function render({
  parent = OFFLINE as EpicRef | null,
  epics = [OFFLINE, HANDOVER] as readonly EpicRef[] | null,
  complete = true,
  canEdit = true,
} = {}) {
  const fixture = TestBed.createComponent(ParentProperty);
  fixture.componentRef.setInput('parent', parent);
  fixture.componentRef.setInput('epics', epics);
  fixture.componentRef.setInput('complete', complete);
  fixture.componentRef.setInput('project', 'Fleet');
  fixture.componentRef.setInput('canEdit', canEdit);
  const picked: (string | null)[] = [];
  const searched: string[] = [];
  fixture.componentInstance.picked.subscribe((key) => picked.push(key));
  fixture.componentInstance.searched.subscribe((text) => searched.push(text));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const trigger = () => el.querySelector<HTMLButtonElement>('button');
  const open = async () => {
    trigger()?.click();
    await fixture.whenStable();
  };
  return { fixture, el, trigger, open, picked, searched };
}

/** The accessible name from aria-labelledby, as a screen reader joins it. */
const nameOf = (button: HTMLElement | null) =>
  (button?.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => {
      const part = document.getElementById(id)?.cloneNode(true) as HTMLElement | undefined;
      part?.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
      return part?.textContent?.trim();
    })
    .join(' ');
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const options = () =>
  [...document.querySelectorAll('.cdk-overlay-container [role="option"]')].map((option) =>
    text(option.querySelector('.tw\\:sr-only')),
  );

describe('ParentProperty', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('draws one line: the key in mono, then the tag, then the chevron; its name says both whole', async () => {
    const { trigger } = await render();
    const drawn = trigger()?.querySelector('.drawn');
    const parts = [...(drawn?.querySelectorAll('.key, app-epic-tag') ?? [])];
    expect([
      parts.map((part) => part.tagName.toLowerCase()),
      text(parts[0]),
      parts[1]?.getAttribute('title'),
      trigger()?.lastElementChild?.tagName.toLowerCase(),
      nameOf(trigger()),
    ]).toEqual([
      ['span', 'app-epic-tag'],
      'FLT-180',
      OFFLINE.title,
      'app-icon',
      `Parent: FLT-180, ${OFFLINE.title}`,
    ]);
  });

  it('says None, quiet, when the issue has no epic', async () => {
    const { trigger } = await render({ parent: null });
    const none = trigger()?.querySelector('.drawn .none');
    // The name holds what is seen: "None", while the list's option says "No epic".
    expect([text(none), trigger()?.querySelector('app-epic-tag'), nameOf(trigger())]).toEqual([
      'None',
      null,
      'Parent: None',
    ]);
  });

  it('shows the issue’s own epic before the epics are read', async () => {
    const { trigger } = await render({ epics: null });
    expect([text(trigger()?.querySelector('.key')), nameOf(trigger())]).toEqual([
      'FLT-180',
      `Parent: FLT-180, ${OFFLINE.title}`,
    ]);
  });

  it('opens a menu of No epic, then the epics with key and tag, a search and the hint', async () => {
    const { open } = await render();
    await open();
    const panel = document.querySelector<HTMLElement>('.cdk-overlay-container .panel');
    expect([
      options(),
      panel?.querySelector('input')?.getAttribute('aria-label') ??
        text(panel?.querySelector('label')),
      text(panel?.querySelector('.wl-hint')),
      panel?.style.getPropertyValue('--select-menu-min'),
      panel?.querySelectorAll('[role="option"] app-epic-tag').length,
    ]).toEqual([
      ['No epic', `FLT-180, ${OFFLINE.title}`, `FLT-212, ${HANDOVER.title}`],
      'Find an epic',
      'Only epics of Fleet can be parents.',
      '360px',
      2,
    ]);
  });

  it('tells the epic picked, or null for No epic, and nothing for the one it has', async () => {
    const { open, picked, fixture } = await render();
    const choose = async (label: string) => {
      await open();
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (each) => text(each.querySelector('.tw\\:sr-only')) === label,
      );
      option?.click();
      await fixture.whenStable();
    };
    await choose(`FLT-212, ${HANDOVER.title}`);
    await choose('No epic');
    await choose(`FLT-180, ${OFFLINE.title}`);
    expect(picked).toEqual(['FLT-212', null]);
  });

  it('asks the server with what was typed only when the first page did not hold every epic', async () => {
    const whole = await render();
    await whole.open();
    const type = (value: string) => {
      const input = document.querySelector<HTMLInputElement>('.cdk-overlay-container input');
      if (!input) return;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    type('depot');
    await whole.fixture.whenStable();
    const wholeSearched = [...whole.searched];
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
    const part = await render({ complete: false });
    await part.open();
    type('depot');
    await part.fixture.whenStable();
    type(' ');
    await part.fixture.whenStable();
    expect([wholeSearched, part.searched]).toEqual([[], ['depot']]);
  });

  it('reads as the same line of text, with no control, for a person who may not change it', async () => {
    const some = await render({ canEdit: false });
    const shown = [
      some.trigger(),
      [...some.el.querySelectorAll('.key, app-epic-tag')].map((part) => part.tagName.toLowerCase()),
      text(some.el.querySelector('.tw\\:sr-only')),
    ];
    TestBed.resetTestingModule();
    const none = await render({ canEdit: false, parent: null });
    expect([...shown, text(none.el)]).toEqual([
      null,
      ['span', 'app-epic-tag'],
      `FLT-180, ${OFFLINE.title}`,
      'None',
    ]);
  });
});
