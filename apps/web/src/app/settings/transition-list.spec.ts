import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Status } from '@wilco/contracts';
import { CODE_REVIEW, IN_PROGRESS, IN_QA, READY_FOR_QA, TO_DO } from './testing';
import { TransitionList } from './transition-list';
import { everyMove, withSources, type WorkflowDraft } from './workflow-draft';

const STATUSES: Status[] = [TO_DO, IN_PROGRESS, CODE_REVIEW, READY_FOR_QA, IN_QA];
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

@Component({
  imports: [TransitionList],
  template: `<app-transition-list
    [statuses]="statuses"
    [(draft)]="draft"
    [disabled]="disabled()"
  />`,
})
class Host {
  readonly statuses = STATUSES;
  readonly draft = signal<WorkflowDraft>(
    withSources(
      withSources(everyMove(STATUSES), IN_QA.id, new Set([IN_PROGRESS.id, CODE_REVIEW.id])),
      READY_FOR_QA.id,
      new Set(),
    ),
  );
  readonly disabled = signal(false);
}

async function render(disabled = false) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.disabled.set(disabled);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const toggle = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find(
      (node) => text(node) === `Can reach ${name} from`,
    );
  const open = async (name: string) => {
    toggle(name)?.click();
    await fixture.whenStable();
    return [...el.querySelectorAll('fieldset')].find(
      (node) => text(node.querySelector('legend')) === `Can reach ${name} from`,
    );
  };
  const box = (scope: Element | undefined, name: string) =>
    [...(scope?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [])].find(
      (node) => text(node.closest('label')) === name,
    );
  const sources = (target: Status) => fixture.componentInstance.draft().get(target.id);
  return { fixture, el, toggle, open, box, sources };
}

describe('TransitionList', () => {
  it('is one fieldset per status named "Can reach In QA from", inside a disclosure each', async () => {
    const { el, open } = await render();
    expect([...el.querySelectorAll('button[aria-expanded]')].map(text)).toEqual(
      STATUSES.map((status) => `Can reach ${status.name} from`),
    );
    for (const status of STATUSES) expect(await open(status.name)).toBeDefined();
    expect(el.querySelectorAll('fieldset').length).toBe(5);
  });

  it('checks Any status and hides the sources', async () => {
    const { open, box } = await render();
    const fieldset = await open('In progress');
    expect(box(fieldset, 'Any status')?.checked).toBe(true);
    expect(box(fieldset, 'To do')).toBeUndefined();
  });

  it('unchecks Any status and shows every other status checked, the same moves made explicit', async () => {
    const { fixture, open, box, sources } = await render();
    const fieldset = await open('In progress');
    box(fieldset, 'Any status')?.click();
    await fixture.whenStable();
    expect(
      [...(fieldset?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [])].map(
        (node) => [text(node.closest('label')), node.checked],
      ),
    ).toEqual([
      ['Any status', false],
      ['To do', true],
      ['Code review', true],
      ['Ready for QA', true],
      ['In QA', true],
    ]);
    expect([...((sources(IN_PROGRESS) as Set<string>) ?? [])]).toEqual(
      [TO_DO, CODE_REVIEW, READY_FOR_QA, IN_QA].map((status) => status.id),
    );
    box(fieldset, 'Any status')?.click();
    await fixture.whenStable();
    expect(sources(IN_PROGRESS)).toBe('any');
  });

  it('checks and unchecks a source', async () => {
    const { fixture, open, box, sources } = await render();
    const fieldset = await open('In QA');
    expect(box(fieldset, 'In progress')?.checked).toBe(true);
    box(fieldset, 'In progress')?.click();
    await fixture.whenStable();
    expect([...(sources(IN_QA) as Set<string>)]).toEqual([CODE_REVIEW.id]);
    box(fieldset, 'To do')?.click();
    await fixture.whenStable();
    expect([...(sources(IN_QA) as Set<string>)].sort()).toEqual([CODE_REVIEW.id, TO_DO.id].sort());
  });

  it('never offers a status as its own source', async () => {
    const { open, box } = await render();
    const fieldset = await open('In QA');
    expect(box(fieldset, 'In QA')).toBeUndefined();
    expect(fieldset?.querySelectorAll('input[type="checkbox"]').length).toBe(5);
  });

  it('summarises a closed disclosure and is described by the summary', async () => {
    const { el, toggle } = await render();
    const summary = (name: string) =>
      text(el.querySelector(`[id="${toggle(name)?.getAttribute('aria-describedby')}"]`));
    expect(summary('In progress')).toBe('From any status');
    expect(summary('In QA')).toBe('From In progress, Code review');
  });

  it('warns "Nothing moves into Ready for QA." under the closed summary and in the open fieldset', async () => {
    const { el, toggle, open } = await render();
    expect(
      text(el.querySelector(`[id="${toggle('Ready for QA')?.getAttribute('aria-describedby')}"]`)),
    ).toBe('From nothing Nothing moves into Ready for QA.');
    const fieldset = await open('Ready for QA');
    expect(text(fieldset)).toContain('Nothing moves into Ready for QA.');
  });

  it('is read-only as lists of text when disabled', async () => {
    const { el } = await render(true);
    expect(el.querySelectorAll('button, input').length).toBe(0);
    expect([...el.querySelectorAll('li')].map(text)).toEqual([
      'To do From any status',
      'In progress From any status',
      'Code review From any status',
      'Ready for QA From nothing Nothing moves into Ready for QA.',
      'In QA From In progress, Code review',
    ]);
  });
});
