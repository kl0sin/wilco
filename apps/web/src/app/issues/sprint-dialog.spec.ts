import { Dialog } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Sprint } from '@wilco/contracts';
import {
  nextMonday,
  openSprintDialog,
  type SprintAnswer,
  type SprintDialogData,
  type SprintDialogMode,
} from './sprint-dialog';
import { SPRINTS } from './testing';

const [ACTIVE, PLANNED] = SPRINTS.sprints as [Sprint, Sprint];

/** The button that opens the dialog, so focus has somewhere to return. */
@Component({ template: `<button type="button" i18n>Plan a sprint</button>` })
class Opener {
  readonly dialog = inject(Dialog);
}

async function open(
  data: SprintDialogMode & { fromMenu?: true },
  answers: SprintAnswer[] = [null],
) {
  const fixture = TestBed.createComponent(Opener);
  await fixture.whenStable();
  const opener = (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLElement;
  opener.focus();
  const sent: unknown[] = [];
  const gate: { open: () => void } = { open: () => undefined };
  let held: Promise<void> | null = null;
  const submit = vi.fn(async (body: unknown) => {
    sent.push(body);
    if (held) await held;
    return answers.shift() ?? null;
  });
  const closed = openSprintDialog(fixture.componentInstance.dialog, {
    ...data,
    submit,
  } as SprintDialogData);
  await fixture.whenStable();
  const pane = () => document.querySelector<HTMLElement>('.cdk-overlay-container [role="dialog"]');
  const field = (label: string) => {
    const labelEl = [...(pane()?.querySelectorAll('label') ?? [])].find((each) =>
      each.textContent?.trim().startsWith(label),
    );
    return labelEl ? document.getElementById(labelEl.getAttribute('for') ?? '') : null;
  };
  const type = (label: string, value: string) => {
    const input = field(label) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const button = (name: string) =>
    [...(pane()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (each) => each.textContent?.trim() === name,
    );
  const hold = () => {
    held = new Promise<void>((resolve) => (gate.open = resolve));
  };
  /** A keydown in Name; jsdom submits no form on Enter, so the browser's implicit submission is played here when nothing prevented it. */
  const press = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    field('Name')?.dispatchEvent(event);
    if (event.key === 'Enter' && !event.defaultPrevented)
      pane()?.querySelector('form')?.requestSubmit();
  };
  return { fixture, pane, field, type, button, sent, submit, closed, opener, hold, gate, press };
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

describe('the sprint days', () => {
  it('proposes the next Monday, or today on a Monday', () => {
    expect(nextMonday('2026-11-19')).toBe('2026-11-23'); // Thursday
    expect(nextMonday('2026-11-22')).toBe('2026-11-23'); // Sunday
    expect(nextMonday('2026-11-21')).toBe('2026-11-23'); // Saturday
    expect(nextMonday('2026-11-23')).toBe('2026-11-23'); // Monday
  });
});

describe('SprintDialog', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('plans the first sprint with a first day, a length and an optional name and goal', async () => {
    const { fixture, pane, field, type, button, sent, closed } = await open({
      mode: 'plan',
      chainedAfter: null,
      weeks: 2,
      nextNumber: 1,
      today: '2026-11-19',
    });
    expect(words(pane()?.querySelector('h2'))).toBe('Plan a sprint');
    // Focus starts in Name (sprint frame 03).
    expect(document.activeElement).toBe(field('Name'));
    expect((field('Name') as HTMLInputElement).placeholder).toBe('Sprint 1');
    expect((field('First day') as HTMLInputElement).value).toBe('2026-11-23');
    expect((field('First day') as HTMLInputElement).min).toBe('2026-11-19');
    expect((field('First day') as HTMLInputElement).max).toBe('2027-11-19');
    expect(words(pane())).toContain('Last day: Sun 6 Dec.');
    type('Goal', 'Ship the first two weeks.');
    button('Plan sprint')?.click();
    await fixture.whenStable();
    expect(sent).toEqual([
      { startDate: '2026-11-23', weeks: 2, goal: 'Ship the first two weeks.' },
    ]);
    await closed;
    expect(pane()).toBeNull();
  });

  it('labels the days First day and Last day and never says Start', async () => {
    const plan = await open({
      mode: 'plan',
      chainedAfter: null,
      weeks: 2,
      nextNumber: 1,
      today: '2026-11-19',
    });
    expect(words(plan.pane())).not.toMatch(/start/i);
    plan.button('Cancel')?.click();
    await plan.closed;
    const edit = await open({
      mode: 'edit',
      sprint: { ...PLANNED, number: 1, name: 'Sprint 1' },
      first: true,
      later: true,
      today: '2026-11-19',
    });
    expect([edit.field('First day'), edit.field('Last day')].every(Boolean)).toBe(true);
    expect(words(edit.pane())).not.toMatch(/start/i);
  });

  it('disables Plan sprint while busy, so a double click plans one sprint', async () => {
    const { fixture, button, sent, hold, gate, closed } = await open({
      mode: 'plan',
      chainedAfter: null,
      weeks: 2,
      nextNumber: 1,
      today: '2026-11-19',
    });
    hold();
    button('Plan sprint')?.click();
    button('Plan sprint')?.click();
    await fixture.whenStable();
    expect(button('Plan sprint')?.getAttribute('aria-busy')).toBe('true');
    gate.open();
    await closed;
    expect(sent).toHaveLength(1);
  });

  it("shows a chained sprint's first day as a sentence and no field, and keeps the last length", async () => {
    const { fixture, pane, field, button, sent } = await open({
      mode: 'plan',
      chainedAfter: ACTIVE,
      weeks: 3,
      nextNumber: 16,
      today: '2026-11-23',
    });
    expect(words(pane()?.querySelector('h2'))).toBe('Plan next sprint');
    expect(field('First day')).toBeNull();
    expect(words(pane()?.querySelector('.chained'))).toBe(
      'Begins on Fri 27 Nov, the day after Sprint 14 ends.',
    );
    expect(words(pane())).toContain('Left empty, it is called Sprint 16.');
    expect(words(pane())).toContain('Last day: Thu 17 Dec.');
    button('Plan sprint')?.click();
    await fixture.whenStable();
    expect(sent).toEqual([{ weeks: 3 }]);
  });

  it('edits name, goal and the last day, sends only what changed, and offers the first day only for the first planned sprint', async () => {
    const { fixture, pane, field, type, button, sent } = await open({
      mode: 'edit',
      sprint: ACTIVE,
      first: false,
      later: true,
      today: '2026-11-23',
    });
    expect(words(pane()?.querySelector('h2'))).toBe('Edit Sprint 14');
    expect(field('First day')).toBeNull();
    expect((field('Name') as HTMLInputElement).value).toBe('Sprint 14');
    expect((field('Last day') as HTMLInputElement).value).toBe('2026-11-26');
    expect((field('Last day') as HTMLInputElement).min).toBe('2026-11-23');
    expect(words(pane())).toContain('Later sprints move by the same number of days.');
    type('Last day', '2026-12-02');
    button('Save')?.click();
    await fixture.whenStable();
    expect(sent).toEqual([{ endDate: '2026-12-02' }]);
  });

  it('moves the last day with the first day of the first planned sprint, and sends both', async () => {
    const sprint1 = {
      ...PLANNED,
      number: 1,
      name: 'Sprint 1',
      startDate: '2026-11-30',
      endDate: '2026-12-11',
    };
    const { fixture, field, type, button, sent } = await open({
      mode: 'edit',
      sprint: sprint1,
      first: true,
      later: false,
      today: '2026-11-19',
    });
    type('First day', '2026-12-07');
    await fixture.whenStable();
    // The server moves the whole sprint with its first day: the dialog shows the last day it will store.
    expect((field('Last day') as HTMLInputElement).value).toBe('2026-12-18');
    button('Save')?.click();
    await fixture.whenStable();
    expect(sent).toEqual([{ startDate: '2026-12-07', endDate: '2026-12-18' }]);
  });

  it("shows each refused field's sentence under its field, keeps what was typed, and the conflict at the top", async () => {
    const { fixture, pane, field, type, button } = await open(
      { mode: 'plan', chainedAfter: null, weeks: 2, nextNumber: 1, today: '2026-11-19' },
      [
        { fields: { startDate: 'too_small' } },
        { message: 'This sprint changed while you were editing. Your change was not saved.' },
      ],
    );
    type('First day', '2026-11-02');
    button('Plan sprint')?.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(field('First day')));
    expect(words(pane())).toContain('Choose today or a later day.');
    expect((field('First day') as HTMLInputElement).value).toBe('2026-11-02');
    expect(field('First day')?.getAttribute('aria-invalid')).toBe('true');
    button('Plan sprint')?.click();
    await fixture.whenStable();
    expect(words(pane()?.querySelector('[role="alert"]'))).toBe(
      'This sprint changed while you were editing. Your change was not saved.',
    );
  });

  it('asks for a cleared last day, or a cleared first day, instead of saving without it', async () => {
    const last = await open({
      mode: 'edit',
      sprint: ACTIVE,
      first: false,
      later: false,
      today: '2026-11-23',
    });
    last.type('Name', 'Sprint 14, renamed');
    last.type('Last day', '');
    last.button('Save')?.click();
    await last.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(last.field('Last day')));
    expect(words(last.pane())).toContain('Choose the last day.');
    expect(last.field('Last day')?.getAttribute('aria-invalid')).toBe('true');
    expect(last.submit).not.toHaveBeenCalled();
    expect(last.pane()).not.toBeNull();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
    const first = await open({
      mode: 'edit',
      sprint: { ...PLANNED, number: 1, name: 'Sprint 1' },
      first: true,
      later: false,
      today: '2026-11-19',
    });
    first.type('First day', '');
    first.button('Save')?.click();
    await first.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(first.field('First day')));
    expect(words(first.pane())).toContain('Choose the first day.');
    expect(first.submit).not.toHaveBeenCalled();
  });

  it('holds Escape while Plan sprint is busy, and shows the refusal that comes back', async () => {
    const { fixture, pane, field, button, hold, gate } = await open(
      { mode: 'plan', chainedAfter: null, weeks: 2, nextNumber: 1, today: '2026-11-19' },
      [{ fields: { startDate: 'too_small' } }],
    );
    hold();
    button('Plan sprint')?.click();
    await fixture.whenStable();
    pane()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
    await fixture.whenStable();
    expect(pane()).not.toBeNull();
    gate.open();
    await vi.waitFor(() => expect(document.activeElement).toBe(field('First day')));
    expect(words(pane())).toContain('Choose today or a later day.');
  });

  it('sends on Mod+Enter from any field, the Goal included, and names the keys on its action', async () => {
    const { field, type, button, sent, closed } = await open({
      mode: 'plan',
      chainedAfter: ACTIVE,
      weeks: 2,
      nextNumber: 16,
      today: '2026-11-23',
    });
    expect(button('Plan sprint')?.getAttribute('aria-keyshortcuts')).toMatch(
      /^(Meta|Control)\+Enter$/,
    );
    type('Goal', 'Hand the depot over.');
    field('Goal')?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await closed;
    expect(sent).toEqual([{ weeks: 2, goal: 'Hand the depot over.' }]);
  });

  it('puts focus on a refused goal', async () => {
    const { fixture, pane, field, button } = await open(
      { mode: 'plan', chainedAfter: null, weeks: 2, nextNumber: 1, today: '2026-11-19' },
      [{ fields: { goal: 'too_big' } }],
    );
    button('Plan sprint')?.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(field('Goal')));
    expect(words(pane())).toContain('Keep the goal to 200 characters.');
  });

  it('takes the sentence at the top away while the change is sent again', async () => {
    const { fixture, pane, type, button, hold, gate } = await open(
      { mode: 'edit', sprint: ACTIVE, first: false, later: false, today: '2026-11-23' },
      [{ message: 'This sprint changed while you were editing. Your change was not saved.' }, null],
    );
    type('Name', 'Sprint 14, renamed');
    button('Save')?.click();
    await fixture.whenStable();
    expect(pane()?.querySelector('[role="alert"]')).not.toBeNull();
    hold();
    button('Save')?.click();
    await fixture.whenStable();
    expect(pane()?.querySelector('[role="alert"]')).toBeNull();
    gate.open();
  });

  it('says today is proposed when today is a Monday', async () => {
    const monday = await open({
      mode: 'plan',
      chainedAfter: null,
      weeks: 2,
      nextNumber: 1,
      today: '2026-11-23',
    });
    expect(words(monday.pane())).toContain('Today, a Monday, is proposed.');
    expect(words(monday.pane())).not.toContain('The next Monday is proposed.');
  });

  it('closes with nothing on Cancel and on Escape, and puts focus back on the button that opened it', async () => {
    const first = await open({
      mode: 'plan',
      chainedAfter: null,
      weeks: 2,
      nextNumber: 1,
      today: '2026-11-19',
    });
    first.button('Cancel')?.click();
    await first.closed;
    expect(first.submit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.activeElement).toBe(first.opener));
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
    const second = await open({
      mode: 'plan',
      chainedAfter: null,
      weeks: 2,
      nextNumber: 1,
      today: '2026-11-19',
    });
    second
      .pane()
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    await second.closed;
    expect(second.submit).not.toHaveBeenCalled();
  });

  describe('opened from the command menu', () => {
    const PLAN = {
      mode: 'plan',
      chainedAfter: ACTIVE,
      weeks: 2,
      nextNumber: 16,
      today: '2026-11-23',
    } as const;

    it('plans nothing on Enter in Name, a second Enter or a held one: an Enter never arms it', async () => {
      const { fixture, press, submit, pane } = await open({ ...PLAN, fromMenu: true });
      press({ key: 'Enter' });
      press({ key: 'Enter' });
      press({ key: 'Enter', repeat: true });
      await fixture.whenStable();
      expect([submit.mock.calls.length, pane() !== null]).toEqual([0, true]);
    });

    it('plans on Enter once another key was typed', async () => {
      const { press, type, sent, closed } = await open({ ...PLAN, fromMenu: true });
      press({ key: 'Enter' });
      press({ key: 'D' });
      type('Name', 'Depot handover');
      press({ key: 'Enter' });
      await closed;
      expect(sent).toEqual([{ weeks: 2, name: 'Depot handover' }]);
    });

    it('plans on Enter after a pointer press inside it', async () => {
      const { press, pane, sent, closed } = await open({ ...PLAN, fromMenu: true });
      press({ key: 'Enter' });
      pane()
        ?.querySelector('form')
        ?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      press({ key: 'Enter' });
      await closed;
      expect(sent).toEqual([{ weeks: 2 }]);
    });

    it('plans at once from its Plan sprint button', async () => {
      const { button, sent, closed } = await open({ ...PLAN, fromMenu: true });
      button('Plan sprint')?.click();
      await closed;
      expect(sent).toEqual([{ weeks: 2 }]);
    });

    it('plans at once on Mod+Enter, even before an Enter could arm it', async () => {
      const { field, sent, closed } = await open({ ...PLAN, fromMenu: true });
      field('Name')?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          metaKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      await closed;
      expect(sent).toEqual([{ weeks: 2 }]);
    });

    it('opened by the page’s own button, Enter in Name plans at once, as before the command menu', async () => {
      const { press, sent, closed } = await open(PLAN);
      press({ key: 'Enter' });
      await closed;
      expect(sent).toEqual([{ weeks: 2 }]);
    });
  });
});
