import type { BoardField, IdeasBoard, Issue, PersonRef } from '@wilco/contracts';
import { fleetIssue } from '../issues/testing';
import { option, options, renderRows } from './row-testing';
import { DEFAULT_VIEW, IDEA_FIELDS, IDEA_PEOPLE, ideaNumbered, ideasBoard } from './testing';

const IDEA_3 = ideaNumbered(3);
const { impact, area, horizon } = IDEA_FIELDS;
/** `PATCH /issues/IDEA-3` answers the issue, whose owner, values and version the row takes. */
const answer = (change: Partial<Issue>): { status: number; body: Issue } => ({
  status: 200,
  body: fleetIssue({
    key: 'IDEA-3',
    projectKey: 'IDEA',
    projectKind: 'ideas',
    title: IDEA_3.title,
    assignee: IDEA_3.owner,
    customValues: IDEA_3.customValues,
    version: 2,
    ...change,
  }),
});
const PEOPLE = {
  status: 200,
  body: Object.values(IDEA_PEOPLE).filter((person) => person.name !== 'Ewa N.'),
};
/** The board's default view with Horizon and Area shown on the rows, grouped by stage. */
const withFields = (board: IdeasBoard): IdeasBoard => ({
  ...board,
  view: {
    ...board.view,
    columns: [...DEFAULT_VIEW.columns, `field:${area.id}`],
    group: 'stage',
  },
});
const trigger = (row: HTMLElement, slot: string) =>
  row.querySelector<HTMLButtonElement>(`[data-slot="${slot}"] button`)!;
/** The text a screen reader takes from an element: what is not hidden from it. */
const spoken = (node: Element) => {
  const copy = node.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  return copy.textContent?.replace(/\s+/g, ' ').trim();
};
/** A trigger's name, from the elements that label it. */
const named = (button: HTMLElement | null) =>
  button
    ?.getAttribute('aria-labelledby')
    ?.split(' ')
    .map((id) => spoken(document.getElementById(id)!))
    .join(' ') ?? null;

describe('IdeaRow editing in place', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('draws the owner and each shown list field as the app’s property selects for people on the board, named as the rail names a property: the field, then the value, the words it shows in that order (WCAG 2.5.3), then the idea it is on, so a row’s control says its row in a list', async () => {
    const { row } = await renderRows();
    const idea = row('IDEA-3');
    const selects = [...idea.querySelectorAll('.facts app-select')];
    expect(selects.map((each) => each.getAttribute('data-look'))).toEqual([
      'property',
      'property',
      'property',
    ]);
    expect([
      named(trigger(idea, 'owner')),
      named(trigger(idea, impact.id)),
      named(trigger(idea, IDEA_FIELDS.effort.id)),
    ]).toEqual([
      `Owner Jan S. for ${IDEA_3.title}`,
      `Impact very high for ${IDEA_3.title}`,
      `Effort high for ${IDEA_3.title}`,
    ]);
  });

  it('gives a person not on the board none of it: no select, no Update, no button in the row', async () => {
    const { row } = await renderRows({}, ideasBoard({ you: { onBoard: false, admin: false } }));
    const idea = row('IDEA-3');
    expect([
      idea.querySelectorAll('app-select').length,
      idea.querySelectorAll('button').length,
      idea.querySelector('.facts .owner')?.textContent?.trim(),
    ]).toEqual([0, 0, 'Jan S.']);
  });

  it('saves a field at once by PATCH with the row’s version, busy meanwhile, then the row shows the answer and says nothing, as the rail does', async () => {
    const { row, writes, settle, toasts, fixture } = await renderRows({
      'PATCH /issues/IDEA-3': answer({
        customValues: { ...IDEA_3.customValues, [impact.id]: impact.options[3]!.id },
      }),
    });
    trigger(row('IDEA-3'), impact.id).focus();
    trigger(row('IDEA-3'), impact.id).click();
    await fixture.whenStable();
    option('high')!.click();
    await settle();
    expect(writes()).toEqual([
      [
        'PATCH',
        '/issues/IDEA-3',
        { version: 1, customValues: { [impact.id]: impact.options[3]!.id } },
      ],
    ]);
    expect([
      trigger(row('IDEA-3'), impact.id).getAttribute('aria-busy'),
      named(trigger(row('IDEA-3'), impact.id)),
      toasts.current(),
      document.activeElement,
    ]).toEqual([null, `Impact high for ${IDEA_3.title}`, null, trigger(row('IDEA-3'), impact.id)]);
  });

  it('sends the version a field opened on when a live read changed it while its menu was open, so the save meets the conflict (review 2026-12-11)', async () => {
    const { row, writes, settle, store, fixture } = await renderRows({
      'PATCH /issues/IDEA-3': {
        status: 409,
        body: { error: { code: 'version_conflict', message: 'Changed.' } },
      },
    });
    trigger(row('IDEA-3'), impact.id).focus();
    trigger(row('IDEA-3'), impact.id).click();
    await fixture.whenStable();
    store.patch(
      answer({
        customValues: { ...IDEA_3.customValues, [impact.id]: impact.options[1]!.id },
        version: 3,
      }).body,
    );
    await fixture.whenStable();
    option('high')!.click();
    await settle();
    expect(writes()[0]?.[2]).toMatchObject({ version: 1 });
  });

  it('changes the owner from the board’s people, found by typing, read once when a menu first opens', async () => {
    const { row, writes, settle, server, toasts, fixture } = await renderRows({
      'GET /projects/IDEA/people': PEOPLE,
      'PATCH /issues/IDEA-3': answer({ assignee: IDEA_PEOPLE.piotr }),
    });
    const owner = trigger(row('IDEA-3'), 'owner');
    owner.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    owner.click();
    await settle();
    expect(document.querySelector('[role="searchbox"], input[type="search"]')).not.toBeNull();
    option('Piotr')!.click();
    await settle();
    expect(writes()).toEqual([
      ['PATCH', '/issues/IDEA-3', { version: 1, assigneeId: IDEA_PEOPLE.piotr.id }],
    ]);
    expect(row('IDEA-3').querySelector('[data-slot="owner"]')?.textContent).toContain('Piotr');
    expect(server.calls.filter((call) => call.path === '/projects/IDEA/people')).toHaveLength(1);
    expect(toasts.current()).toBeNull();
    void fixture;
  });

  it('offers you right after Unassigned, marked “(you)” in the list only, as an issue’s Assignee does', async () => {
    const { row, settle } = await renderRows({ 'GET /projects/IDEA/people': PEOPLE });
    const owner = trigger(row('IDEA-3'), 'owner');
    owner.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    owner.click();
    await settle();
    const people = PEOPLE.body.map((person) => person.name).filter((name) => name !== 'Anna K.');
    expect(options().map(spoken)).toEqual(['Unassigned', 'Anna K. (you)', ...people]);
    // A row Anna owns names her as any owner is named.
    const hers = ideasBoard().items.find((item) => item.owner?.id === IDEA_PEOPLE.anna.id)!;
    expect(named(trigger(row(hers.key), 'owner'))).toBe(`Owner Anna K. for ${hers.title}`);
    // Drawn so too (review m5).
    expect(
      trigger(row(hers.key), 'owner')
        .querySelector('.drawn')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim(),
    ).toBe('Anna K.');
  });

  it('on a 409 reads the board again and says so; the row shows the other person’s change', async () => {
    const theirs = ideasBoard({
      items: ideasBoard().items.map((item) =>
        item.key === 'IDEA-3'
          ? {
              ...item,
              customValues: { ...item.customValues, [impact.id]: impact.options[1]!.id },
              version: 5,
            }
          : item,
      ),
    });
    const { row, settle, toasts, fixture } = await renderRows({
      'GET /ideas': [
        { status: 200, body: ideasBoard() },
        { status: 200, body: theirs },
      ],
      'PATCH /issues/IDEA-3': {
        status: 409,
        body: { statusCode: 409, code: 'version_conflict', message: 'Changed.' },
      },
    });
    trigger(row('IDEA-3'), impact.id).click();
    await fixture.whenStable();
    option('high')!.click();
    await settle();
    await settle();
    expect([named(trigger(row('IDEA-3'), impact.id)), toasts.current()?.text]).toEqual([
      `Impact low for ${IDEA_3.title}`,
      'Someone changed this idea meanwhile; it shows their change now.',
    ]);
  });

  it('says a refusal in a toast and keeps the value it had', async () => {
    const { row, settle, toasts, fixture } = await renderRows({
      'PATCH /issues/IDEA-3': {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'Forbidden' },
      },
    });
    trigger(row('IDEA-3'), impact.id).click();
    await fixture.whenStable();
    option('high')!.click();
    await settle();
    expect([named(trigger(row('IDEA-3'), impact.id)), toasts.current()?.text]).toEqual([
      `Impact very high for ${IDEA_3.title}`,
      'You can no longer change issues in this project.',
    ]);
  });

  it('keeps Horizon read-only on a done idea, its other fields editable, and no Update', async () => {
    const { row, store, settle } = await renderRows({}, withFields(ideasBoard()));
    // Shipped starts folded: open it.
    store.fold('shipped', true);
    await settle();
    const shipped = row('IDEA-5');
    expect(shipped.querySelector(`[data-slot="${horizon.id}"] button`)).toBeNull();
    expect(shipped.querySelector(`[data-slot="${horizon.id}"]`)?.textContent).toContain('Now');
    expect(shipped.querySelector(`[data-slot="${area.id}"] button`)).not.toBeNull();
    expect(shipped.querySelector('.update')).toBeNull();
    expect(row('IDEA-3').querySelector(`[data-slot="${horizon.id}"] button`)).not.toBeNull();
  });

  it('draws a labelled value’s name and value as two words in its trigger (label in name, WCAG 2.5.3)', async () => {
    const { el } = await renderRows({}, withFields(ideasBoard()));
    // The filled ones: an empty field draws its name alone.
    const names = [...el.querySelectorAll(`[data-slot="${area.id}"] button .drawn small`)].filter(
      (name) => name.parentElement?.querySelector('.value'),
    );
    expect(names.length).toBeGreaterThan(0);
    expect(names.map((name) => name.nextSibling?.textContent)).toEqual(names.map(() => ' '));
  });

  it('offers an empty list field, named at the end of the facts line, as a select that fills it', async () => {
    const { row } = await renderRows({}, withFields(ideasBoard()));
    const idea = row('IDEA-38');
    expect(named(trigger(idea, area.id))).toBe(`Area None for ${ideaNumbered(38).title}`);
    expect(trigger(idea, area.id).closest('.empty')).not.toBeNull();
  });

  it('shows the value it keeps while the save is on its way, the select busy and closed', async () => {
    const { row, server, fixture } = await renderRows();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      init?.method === 'PATCH' ? new Promise<Response>(() => undefined) : server.fetch(input, init),
    );
    trigger(row('IDEA-3'), impact.id).click();
    await fixture.whenStable();
    option('high')!.click();
    // The save never answers, so the page never settles: wait for what is asserted.
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(trigger(row('IDEA-3'), impact.id).getAttribute('aria-busy')).toBe('true');
    });
    const busy = trigger(row('IDEA-3'), impact.id);
    expect([
      busy.getAttribute('aria-busy'),
      named(busy),
      document.querySelector('[role="option"]'),
    ]).toEqual(['true', `Impact very high for ${IDEA_3.title}`, null]);
  });

  it('keeps focus on the field when a first value fills it, and when Clear empties it', async () => {
    const filled = { ...ideaNumbered(38).customValues, [area.id]: area.options[0]!.id };
    const { row, settle, fixture, writes } = await renderRows(
      {
        'PATCH /issues/IDEA-38': [
          {
            status: 200,
            body: fleetIssue({
              key: 'IDEA-38',
              projectKey: 'IDEA',
              projectKind: 'ideas',
              customValues: filled,
              version: 2,
            }),
          },
          {
            status: 200,
            body: fleetIssue({
              key: 'IDEA-38',
              projectKey: 'IDEA',
              projectKind: 'ideas',
              customValues: ideaNumbered(38).customValues,
              version: 3,
            }),
          },
        ],
      },
      withFields(ideasBoard()),
    );
    trigger(row('IDEA-38'), area.id).focus();
    trigger(row('IDEA-38'), area.id).click();
    await fixture.whenStable();
    option(area.options[0]!.label)!.click();
    await settle();
    expect([writes().length, document.activeElement]).toEqual([
      1,
      trigger(row('IDEA-38'), area.id),
    ]);
    expect(trigger(row('IDEA-38'), area.id).closest('.empty')).toBeNull();
    trigger(row('IDEA-38'), area.id).click();
    await fixture.whenStable();
    option('Clear')!.click();
    await settle();
    expect([writes().length, document.activeElement]).toEqual([
      2,
      trigger(row('IDEA-38'), area.id),
    ]);
  });
});

describe('IdeaRow person and several-of-a-list fields', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  const SPONSOR: BoardField = {
    ...IDEA_FIELDS.goal,
    id: '019aa0c0-0000-7000-8000-000000000781',
    name: 'Sponsor',
    type: 'user',
    role: null,
    options: [],
  };
  const DEPOTS: BoardField = {
    ...IDEA_FIELDS.goal,
    id: '019aa0c0-0000-7000-8000-000000000782',
    name: 'Depots',
    type: 'multi_select',
    role: null,
    options: [
      {
        id: '019aa0c0-0000-7000-8000-000000000783',
        label: 'Northgate',
        color: 'st-todo',
        retired: false,
      },
      {
        id: '019aa0c0-0000-7000-8000-000000000784',
        label: 'Riverside',
        color: 'st-todo',
        retired: false,
      },
    ],
  };
  /** IDEA-3 sponsored by `who`, in two depots; both fields shown on the rows, grouped by stage. */
  const board = (who: string | null, people: PersonRef[], onBoard = true): IdeasBoard => {
    const base = ideasBoard({ you: { onBoard, admin: false } });
    return {
      ...base,
      fields: [...base.fields, SPONSOR, DEPOTS],
      people,
      view: {
        ...base.view,
        columns: [...DEFAULT_VIEW.columns, `field:${SPONSOR.id}`, `field:${DEPOTS.id}`],
        group: 'stage',
      },
      items: base.items.map((item) =>
        item.key === 'IDEA-3'
          ? {
              ...item,
              customValues: {
                ...item.customValues,
                ...(who ? { [SPONSOR.id]: who } : {}),
                [DEPOTS.id]: DEPOTS.options.map((each) => each.id),
              },
            }
          : item,
      ),
    };
  };

  it('draws a person field’s value as the owner is drawn, by the name the board’s answer carries', async () => {
    const { row } = await renderRows({}, board(IDEA_PEOPLE.piotr.id, [IDEA_PEOPLE.piotr], false));
    const slot = row('IDEA-3').querySelector(`[data-slot="${SPONSOR.id}"]`)!;
    expect(slot.querySelector('app-person-label')).not.toBeNull();
    expect(slot.textContent?.replace(/\s+/g, ' ').trim()).toBe('Sponsor Piotr');
  });

  it('says “Someone” for a person the answer does not name, as the rail does', async () => {
    const { row } = await renderRows({}, board(IDEA_PEOPLE.olek.id, [], false));
    expect(row('IDEA-3').querySelector(`[data-slot="${SPONSOR.id}"]`)?.textContent).toContain(
      'Someone',
    );
  });

  it('changes a person field in place with the owner’s select, from the board’s people, and Clear while it holds someone', async () => {
    const { row, writes, settle, fixture } = await renderRows(
      {
        'GET /projects/IDEA/people': PEOPLE,
        'PATCH /issues/IDEA-3': answer({
          customValues: { ...IDEA_3.customValues, [SPONSOR.id]: IDEA_PEOPLE.maja.id },
        }),
      },
      board(IDEA_PEOPLE.piotr.id, [IDEA_PEOPLE.piotr]),
    );
    const sponsor = trigger(row('IDEA-3'), SPONSOR.id);
    expect(named(sponsor)).toBe(`Sponsor Piotr for ${IDEA_3.title}`);
    sponsor.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    sponsor.click();
    await settle();
    expect(document.querySelector('[role="searchbox"], input[type="search"]')).not.toBeNull();
    expect(option('Clear')).toBeDefined();
    option('Maja W.')!.click();
    await settle();
    expect(writes()).toEqual([
      [
        'PATCH',
        '/issues/IDEA-3',
        { version: 1, customValues: { [SPONSOR.id]: IDEA_PEOPLE.maja.id } },
      ],
    ]);
    expect(row('IDEA-3').querySelector(`[data-slot="${SPONSOR.id}"]`)?.textContent).toContain(
      'Maja W.',
    );
    void fixture;
  });

  it('reads a several-of-a-list value as words on one line with the whole of it in its title, changed on the idea’s page', async () => {
    const { row } = await renderRows({}, board(null, []));
    const slot = row('IDEA-3').querySelector<HTMLElement>(`[data-slot="${DEPOTS.id}"]`)!;
    expect(slot.querySelector('app-select')).toBeNull();
    const value = slot.querySelector<HTMLElement>('.value')!;
    expect(value.textContent?.trim()).toBe('Northgate, Riverside');
    expect(value.title).toBe('Northgate, Riverside');
    expect(value.classList).toContain('several');
  });
});
