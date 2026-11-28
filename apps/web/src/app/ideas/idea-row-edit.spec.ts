import type { IdeasBoard, Issue } from '@wilco/contracts';
import { fleetIssue } from '../issues/testing';
import { option, renderRows } from './row-testing';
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

  it('draws the owner and each shown list field as the app’s property selects for people on the board, named by the field, the idea and the value', async () => {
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
      'Owner of “Drivers can work a whole shift without signal”: Jan S.',
      'Impact of “Drivers can work a whole shift without signal”: very high',
      'Effort of “Drivers can work a whole shift without signal”: high',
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

  it('saves a field at once by PATCH with the row’s version, busy meanwhile, then the row shows the answer and the toast offers Undo', async () => {
    const { row, writes, settle, toasts, fixture } = await renderRows({
      'PATCH /issues/IDEA-3': answer({
        customValues: { ...IDEA_3.customValues, [impact.id]: impact.options[3]!.id },
      }),
    });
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
      toasts.current()?.text,
      toasts.current()?.action?.label,
    ]).toEqual([
      null,
      'Impact of “Drivers can work a whole shift without signal”: high',
      'Impact of “Drivers can work a whole shift without signal”: high.',
      'Undo',
    ]);
  });

  it('puts the value before back on Undo, through the same queue with the answer’s version, and keeps focus on the field', async () => {
    const { row, writes, settle, toasts, fixture } = await renderRows({
      'PATCH /issues/IDEA-3': [
        answer({ customValues: { ...IDEA_3.customValues, [impact.id]: impact.options[3]!.id } }),
        answer({ customValues: IDEA_3.customValues, version: 3 }),
      ],
    });
    trigger(row('IDEA-3'), impact.id).click();
    await fixture.whenStable();
    option('high')!.click();
    await settle();
    const saidFirst = toasts.current()!.text;
    toasts.current()!.action!.run();
    // The Undo goes at once, before the server answers, so nothing can press it a second time.
    expect([toasts.current()?.text, toasts.current()?.action]).toEqual([saidFirst, undefined]);
    await settle();
    await settle();
    expect(writes().at(-1)).toEqual([
      'PATCH',
      '/issues/IDEA-3',
      { version: 2, customValues: { [impact.id]: impact.options[4]!.id } },
    ]);
    expect([
      named(trigger(row('IDEA-3'), impact.id)),
      toasts.current()?.text,
      toasts.current()?.action,
      document.activeElement,
    ]).toEqual([
      'Impact of “Drivers can work a whole shift without signal”: very high',
      'Put back.',
      undefined,
      trigger(row('IDEA-3'), impact.id),
    ]);
  });

  it('changes the owner from the board’s people, found by typing, read once when a menu first opens', async () => {
    const { row, writes, settle, server, fixture } = await renderRows({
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
    void fixture;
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
      'Impact of “Drivers can work a whole shift without signal”: low',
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
      'Impact of “Drivers can work a whole shift without signal”: very high',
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

  it('offers an empty list field, named at the end of the facts line, as a select that fills it', async () => {
    const { row } = await renderRows({}, withFields(ideasBoard()));
    const idea = row('IDEA-38');
    expect(named(trigger(idea, area.id))).toBe(
      'Area of “Weekly delivery summary for each customer”: None',
    );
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
    ]).toEqual([
      'true',
      'Impact of “Drivers can work a whole shift without signal”: very high',
      null,
    ]);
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
