import { TestBed } from '@angular/core/testing';
import { LabelsProperty } from './labels-property';

async function render({
  labels = ['auth', 'tablet'] as readonly string[],
  canEdit = true,
  editing = false,
  draft = null as string | null,
  error = '',
} = {}) {
  const fixture = TestBed.createComponent(LabelsProperty);
  fixture.componentRef.setInput('labels', labels);
  fixture.componentRef.setInput('canEdit', canEdit);
  fixture.componentRef.setInput('editing', editing);
  fixture.componentRef.setInput('draft', draft);
  fixture.componentRef.setInput('error', error);
  const emitted: unknown[][] = [];
  const instance = fixture.componentInstance;
  instance.edit.subscribe(() => emitted.push(['edit']));
  instance.typed.subscribe((typed) => emitted.push(['typed', typed]));
  instance.save.subscribe((save) => emitted.push(['save', save]));
  instance.discard.subscribe(() => emitted.push(['discard']));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = () => el.querySelector<HTMLInputElement>('input');
  const chips = () => [...el.querySelectorAll('app-chip')].map((chip) => chip.textContent?.trim());
  return { fixture, el, emitted, field, chips };
}

describe('LabelsProperty', () => {
  it('shows the labels as chips and None when there are none', async () => {
    const some = await render();
    TestBed.resetTestingModule();
    const none = await render({ labels: [] });
    expect([
      some.chips(),
      some.field(),
      none.chips(),
      none.el.textContent?.replace(/\s+/g, ' ').trim(),
      none.el.querySelector('button')?.getAttribute('aria-label'),
    ]).toEqual([['auth', 'tablet'], null, [], 'None', 'Edit labels']);
  });

  it('opens the field in place with the labels joined by commas, focused', async () => {
    const { el, fixture, emitted, field } = await render();
    el.querySelector('button')?.click();
    fixture.componentRef.setInput('editing', true);
    await fixture.whenStable();
    fixture.componentInstance.focus();
    expect([
      emitted,
      field()?.value,
      document.activeElement === field(),
      field()?.labels?.[0]?.textContent?.trim(),
      el.querySelector('app-chip'),
    ]).toEqual([[['edit']], 'auth, tablet', true, 'Labels (optional)', null]);
  });

  it('shows the labels as they are now while nothing is typed, and what was typed once it is', async () => {
    const { fixture, field } = await render({ editing: true });
    fixture.componentRef.setInput('labels', ['auth', 'tablet', 'sso']);
    await fixture.whenStable();
    const untouched = field()?.value;
    fixture.componentRef.setInput('draft', 'mine');
    fixture.componentRef.setInput('labels', ['x']);
    await fixture.whenStable();
    expect([untouched, field()?.value]).toEqual(['auth, tablet, sso', 'mine']);
  });

  it('puts focus on Edit labels while the field is closed', async () => {
    const { el, fixture } = await render();
    fixture.componentInstance.focus();
    expect(document.activeElement).toBe(el.querySelector('button'));
  });

  it('emits typed, save on Enter and on leaving, cancel on Escape', async () => {
    const { emitted, field } = await render({ editing: true, draft: 'auth' });
    const input = field() as HTMLInputElement;
    input.value = 'auth, sso';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    input.dispatchEvent(new FocusEvent('blur'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(emitted).toEqual([
      ['typed', 'auth, sso'],
      ['save', { back: true }],
      ['save', { back: false }],
      ['discard'],
    ]);
  });

  it('shows the error under the field through the form field, not a live region of its own', async () => {
    const error = 'Up to 20 labels, each at most 50 characters.';
    const { el, field } = await render({ editing: true, draft: 'x', error });
    const said = (field()?.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => el.querySelector(`#${id}`)?.textContent?.trim());
    expect([
      said.includes(error),
      field()?.getAttribute('aria-invalid'),
      el.querySelector('[aria-live]'),
    ]).toEqual([true, 'true', null]);
  });

  it('keeps a 50-character label whole in its chip’s name', async () => {
    const long = 'periodic tachograph inspection and tractor licence';
    const { el, chips } = await render({ labels: [long], canEdit: false });
    expect([long.length, chips(), el.querySelector('app-chip')?.getAttribute('title')]).toEqual([
      50,
      [long],
      long,
    ]);
  });
});
