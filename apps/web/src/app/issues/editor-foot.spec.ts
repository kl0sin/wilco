import { TestBed } from '@angular/core/testing';
import { EditorFoot } from './editor-foot';

async function render(inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(EditorFoot);
  fixture.componentRef.setInput('length', 0);
  fixture.componentRef.setInput('action', 'Save');
  fixture.componentRef.setInput('busyLabel', 'Saving the description…');
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const spies = { act: vi.fn(), cancel: vi.fn() };
  fixture.componentInstance.act.subscribe(spies.act);
  fixture.componentInstance.cancelled.subscribe(spies.cancel);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  // A key cap beside a button's words is hidden from screen readers: left out, as the name leaves it.
  const spoken = (node: Node): string =>
    node.nodeType === Node.TEXT_NODE
      ? (node.textContent ?? '')
      : (node as Element).getAttribute?.('aria-hidden') === 'true'
        ? ''
        : [...node.childNodes].map(spoken).join(' ');
  const text = (node: Element | null | undefined) =>
    node ? spoken(node).replace(/\s+/g, ' ').trim() : undefined;
  const buttons = () => [...el.querySelectorAll('button')].map((node) => text(node));
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((node) => text(node) === name);
  return { fixture, el, text, buttons, button, ...spies };
}

describe('EditorFoot', () => {
  it('shows Cancel and the action with its key cap, and emits each', async () => {
    const { el, buttons, button, act, cancel } = await render({ length: 4 });
    button('Save')?.click();
    button('Cancel')?.click();
    expect([
      buttons(),
      button('Save')?.getAttribute('aria-keyshortcuts'),
      !!button('Save')?.querySelector('app-key-cap'),
      [button('Cancel')?.className, button('Save')?.className],
      act.mock.calls.length,
      cancel.mock.calls.length,
      el.querySelector('.restored'),
      el.querySelector('.count'),
    ]).toEqual([
      ['Cancel', 'Save'],
      expect.stringMatching(/^(Meta|Control)\+Enter$/),
      true,
      ['wl-btn wl-btn--ghost wl-btn--md', 'wl-btn wl-btn--accent wl-btn--md'],
      1,
      1,
      null,
      null,
    ]);
  });

  it('names the action by its input: Comment', async () => {
    const { buttons } = await render({ action: 'Comment', busyLabel: 'Sending the comment…' });
    expect(buttons()).toEqual(['Cancel', 'Comment']);
  });

  it('shows the restored line with its clock, and a status line in its place', async () => {
    const { el, text, fixture } = await render({ restored: true });
    expect([
      text(el.querySelector('.actions .restored')),
      el.querySelector('.restored app-icon')?.getAttribute('aria-hidden'),
    ]).toEqual(['Restored what you were writing.', 'true']);
    fixture.componentRef.setInput('status', 'Not saved: this comment changed meanwhile.');
    await fixture.whenStable();
    expect([
      el.querySelectorAll('.restored, .status').length,
      text(el.querySelector('.status')),
    ]).toEqual([1, 'Not saved: this comment changed meanwhile.']);
  });

  it('counts in the last tenth before the limit, marks it past it, and takes the action away', async () => {
    const { el, button, act, fixture } = await render({ length: 44_999 });
    expect(el.querySelector('.count')).toBeNull();
    fixture.componentRef.setInput('length', 45_000);
    await fixture.whenStable();
    expect([
      el.querySelector('.count')?.textContent?.trim(),
      el.querySelector('.count')?.classList.contains('over'),
      button('Save')?.getAttribute('aria-disabled'),
    ]).toEqual(['45,000 / 50,000', false, null]);
    fixture.componentRef.setInput('length', 50_001);
    await fixture.whenStable();
    button('Save')?.click();
    expect([
      el.querySelector('.count')?.classList.contains('over'),
      button('Save')?.getAttribute('aria-disabled'),
      act.mock.calls.length,
    ]).toEqual([true, 'true', 0]);
  });

  it('takes the action away while blank', async () => {
    const { button, act } = await render({ blank: true, length: 3 });
    button('Save')?.click();
    expect([button('Save')?.getAttribute('aria-disabled'), act.mock.calls.length]).toEqual([
      'true',
      0,
    ]);
  });

  it('is busy while the action is on its way and swallows another press', async () => {
    const { button, act } = await render({ length: 3, busy: true });
    button('Save')?.click();
    expect([button('Save')?.getAttribute('aria-busy'), act.mock.calls.length]).toEqual(['true', 0]);
  });

  it('shows Close alone when read-only, which cancels', async () => {
    const { buttons, button, cancel } = await render({ length: 3, readOnly: true });
    button('Close')?.click();
    expect([buttons(), button('Close')?.className, cancel.mock.calls.length]).toEqual([
      ['Close'],
      'wl-btn wl-btn--line wl-btn--md',
      1,
    ]);
  });
});
