import { Dialog } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { openRemoveDialog, type RemoveChoice, type RemoveDialogData } from './remove-dialog';
import { BUG, CLOSED, DONE, TASK } from './testing';

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (node) => node.textContent?.replace(/\s+/g, ' ').trim() === name,
  );
const trigger = (prefix: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button[aria-haspopup]')].find(
    (node) =>
      (node.getAttribute('aria-labelledby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent?.trim())
        .join(' ')
        .startsWith(prefix),
  );
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** An option's name: the select says its label, which it also keeps visually hidden beside a drawn option. */
const optionName = (node: Element) =>
  (node.querySelector('[class~="tw:sr-only"]') ?? node).textContent?.trim();
const pick = async (prefix: string, option: string) => {
  trigger(prefix)?.click();
  await settle();
  [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    .find((node) => optionName(node) === option)
    ?.click();
  await settle();
};

function open(data: Partial<RemoveDialogData> = {}, answer: string | null = null) {
  const sent: RemoveChoice[] = [];
  const done = openRemoveDialog(TestBed.inject(Dialog), {
    kind: 'type',
    name: 'Bug',
    inUse: () => false,
    targets: () => [{ id: TASK.id, name: 'Task', glyph: 'task', resolutions: [] }],
    remove: (choice) => {
      sent.push(choice);
      return Promise.resolve(answer);
    },
    ...data,
  });
  return { done, sent };
}

describe('openRemoveDialog', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('says "No issue uses Bug." and removes without a choice', async () => {
    const { done, sent } = open();
    await settle();
    expect(dialog()?.getAttribute('aria-modal')).toBe('true');
    expect(
      document.getElementById(dialog()?.getAttribute('aria-labelledby') ?? '')?.textContent,
    ).toBe('Remove Bug?');
    expect(dialog()?.textContent).toContain('No issue uses Bug.');
    expect(trigger('Move its issues to')).toBeUndefined();
    button('Remove Bug')?.click();
    await done;
    expect(sent).toEqual([{}]);
    expect(dialog()).toBeNull();
  });

  it('asks for a destination when issues use it and holds Remove, focusable and described by why, until one is chosen', async () => {
    const { done, sent } = open({
      inUse: () => true,
      targets: () => [
        { id: TASK.id, name: 'Task', glyph: 'task', resolutions: [] },
        { id: BUG.id + 'x', name: 'Incident', glyph: 'bug', resolutions: [] },
      ],
    });
    await settle();
    expect(dialog()?.textContent).toContain('Issues use Bug. Choose the type they move to.');
    const remove = button('Remove Bug');
    expect([remove?.disabled, remove?.getAttribute('aria-disabled')]).toEqual([false, 'true']);
    expect(
      document.getElementById(remove?.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toContain('Choose the type they move to.');
    remove?.click();
    await settle();
    expect(sent).toEqual([]);
    await pick('Move its issues to', 'Task');
    expect(remove?.getAttribute('aria-disabled')).toBeNull();
    expect(remove?.getAttribute('aria-describedby')).toBeNull();
    remove?.click();
    await done;
    expect(sent).toEqual([{ moveTo: TASK.id }]);
  });

  it('asks for a resolution when the chosen status has a list', async () => {
    const { done, sent } = open({
      kind: 'status',
      name: 'In QA',
      inUse: () => true,
      targets: () => [
        { id: DONE.id, name: 'Done', glyph: 'st-done', resolutions: [] },
        { id: CLOSED.id, name: 'Closed', glyph: 'st-closed', resolutions: CLOSED.resolutions },
      ],
    });
    await settle();
    expect(dialog()?.textContent).toContain('Issues use In QA. Choose the status they move to.');
    await pick('Move its issues to', 'Done');
    expect(trigger('Resolution')).toBeUndefined();
    await pick('Move its issues to', 'Closed');
    expect(button('Remove In QA')?.getAttribute('aria-disabled')).toBe('true');
    await pick('Resolution', 'Duplicate');
    button('Remove In QA')?.click();
    await done;
    expect(sent).toEqual([{ moveTo: CLOSED.id, resolution: 'Duplicate' }]);
  });

  it('stays open, busy while it sends, and shows the sentence it is answered with', async () => {
    let answer: (value: string | null) => void = () => undefined;
    const { sent } = open({
      inUse: () => true,
      remove: (choice) => {
        sent.push(choice);
        return new Promise((resolve) => (answer = resolve));
      },
    });
    await settle();
    await pick('Move its issues to', 'Task');
    button('Remove Bug')?.click();
    await settle();
    expect(button('Remove Bug')?.getAttribute('aria-busy')).toBe('true');
    // A second press while it sends does nothing.
    button('Remove Bug')?.click();
    answer('That type is gone. Choose another.');
    await settle();
    await settle();
    expect(dialog()).not.toBeNull();
    expect(dialog()?.textContent).toContain('That type is gone. Choose another.');
    expect(sent).toHaveLength(1);
  });

  it('takes focus to the choice that went, with its sentence', async () => {
    const { sent } = open({ inUse: () => true }, 'That type is gone. Choose another.');
    await settle();
    await pick('Move its issues to', 'Task');
    button('Remove Bug')?.click();
    await settle();
    await settle();
    const select = trigger('Move its issues to');
    expect(document.activeElement).toBe(select);
    expect(
      (select?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent?.trim()),
    ).toContain('That type is gone. Choose another.');
    expect(sent).toHaveLength(1);
  });

  it('shows the sentence of a refusal when there was no choice to make, and stays open', async () => {
    open({}, 'Bug was not removed. Try again.');
    await settle();
    button('Remove Bug')?.click();
    await settle();
    await settle();
    expect(dialog()?.textContent).toContain('Bug was not removed. Try again.');
    expect(button('Remove Bug')?.getAttribute('aria-disabled')).toBeNull();
  });

  it('answers null on Cancel and on Escape', async () => {
    const cancelled = open();
    await settle();
    button('Cancel')?.click();
    await cancelled.done;
    expect([cancelled.sent, dialog()]).toEqual([[], null]);
    const escaped = open();
    await settle();
    // CDK reads keyCode, as confirm-dialog.spec.ts's key events carry it.
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
    );
    await escaped.done;
    expect([escaped.sent, dialog()]).toEqual([[], null]);
  });

  it('ignores Escape and the backdrop while it removes, and closes once the removal is done', async () => {
    let answer: (value: string | null) => void = () => undefined;
    let closed = false;
    const { done } = open({ remove: () => new Promise((resolve) => (answer = resolve)) });
    void done.then(() => (closed = true));
    await settle();
    button('Remove Bug')?.click();
    await settle();
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
    );
    document.querySelector<HTMLElement>('.wl-veil')?.click();
    await settle();
    expect([closed, dialog() !== null]).toEqual([false, true]);
    answer(null);
    await done;
    expect(dialog()).toBeNull();
  });

  it('cancels with Escape again after a refusal', async () => {
    const { done } = open({}, 'Bug was not removed. Try again.');
    await settle();
    button('Remove Bug')?.click();
    await settle();
    await settle();
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
    );
    await done;
    expect(dialog()).toBeNull();
  });

  it('is drawn in the shared dialog card', async () => {
    open();
    await settle();
    expect(dialog()?.querySelector('app-dialog-card')).not.toBeNull();
  });

  it('starts on Cancel', async () => {
    open();
    await settle();
    await settle();
    expect(document.activeElement).toBe(button('Cancel'));
  });
});
