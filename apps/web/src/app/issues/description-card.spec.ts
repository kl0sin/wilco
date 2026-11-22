import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { DescriptionCard } from './description-card';

const SOURCE = '# Steps\n\nSign in on a tablet.';

async function render(
  inputs: {
    description?: string;
    canEdit?: boolean;
    editing?: boolean;
    draft?: string;
    restored?: boolean;
    saving?: boolean;
  } = {},
) {
  const fixture = TestBed.createComponent(DescriptionCard);
  fixture.componentRef.setInput('description', SOURCE);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const spies = { edit: vi.fn(), typed: vi.fn(), save: vi.fn(), close: vi.fn() };
  fixture.componentInstance.edit.subscribe(spies.edit);
  fixture.componentInstance.typed.subscribe(spies.typed);
  fixture.componentInstance.save.subscribe(spies.save);
  fixture.componentInstance.closeEditor.subscribe(spies.close);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((node) => text(node) === name);
  return { fixture, el, text, button, ...spies };
}

describe('DescriptionCard', () => {
  it('shows the heading, the Markdown and Edit for a person who may edit', async () => {
    const { el, text, button, edit } = await render({ canEdit: true });
    button('Edit')?.click();
    expect([
      text(el.querySelector('h2')),
      text(el.querySelector('.prose h3')),
      el.querySelector('h1'),
      button('Edit')?.getAttribute('aria-label'),
      button('Edit')?.querySelector('app-icon')?.getAttribute('aria-hidden'),
      edit.mock.calls.length,
      el.querySelector('.card'),
      el.querySelector('section')?.classList.contains('wl-card'),
    ]).toEqual(['Description', 'Steps', null, 'Edit description', 'true', 1, null, true]);
    TestBed.resetTestingModule();
    const read = await render();
    expect([text(read.el.querySelector('.prose p')), read.button('Edit')]).toEqual([
      'Sign in on a tablet.',
      undefined,
    ]);
  });

  it('says No description. when there is none, with Edit still there', async () => {
    const { el, text, button } = await render({ description: '', canEdit: true });
    expect([
      text(el.querySelector('p')),
      el.querySelector('p')?.classList.contains('none'),
      el.querySelector('.prose'),
      !!button('Edit'),
    ]).toEqual(['No description.', true, null, true]);
  });

  it('swaps to the editor with the draft and emits typed, save and close', async () => {
    const { el, button, typed, save, close } = await render({
      canEdit: true,
      editing: true,
      draft: 'Left here',
    });
    const area = el.querySelector('textarea[aria-label="Description"]') as HTMLTextAreaElement;
    area.value = 'Left here, and more';
    area.dispatchEvent(new Event('input'));
    button('Save')?.click();
    button('Cancel')?.click();
    expect([
      el.querySelector('.prose'),
      button('Edit'),
      area.getAttribute('maxlength'),
      typed.mock.calls,
      save.mock.calls.length,
      close.mock.calls.length,
    ]).toEqual([null, undefined, '50000', [['Left here, and more']], 1, 1]);
  });

  it('closes on Escape', async () => {
    const { el, close } = await render({ canEdit: true, editing: true, draft: 'x' });
    el.querySelector('textarea')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(close.mock.calls.length).toBe(1);
  });

  it('says once, beside the actions, that a stored draft came back', async () => {
    const { el, text, fixture } = await render({
      canEdit: true,
      editing: true,
      draft: 'Left here',
      restored: true,
    });
    await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS));
    expect([
      text(el.querySelector('.actions .restored')),
      el.querySelector('.restored app-icon')?.getAttribute('aria-hidden'),
      document.getElementById('wl-announcer')?.textContent,
    ]).toEqual(['Restored what you were writing.', 'true', 'Restored what you were writing.']);
    fixture.componentRef.setInput('restored', false);
    await fixture.whenStable();
    expect(el.querySelector('.restored')).toBeNull();
  });

  it('shows Save busy while the save is on its way, and sends nothing on another press', async () => {
    const { el, button, save, fixture } = await render({
      canEdit: true,
      editing: true,
      draft: 'Left here',
      saving: true,
    });
    button('Save')?.click();
    expect([button('Save')?.getAttribute('aria-busy'), save.mock.calls.length]).toEqual([
      'true',
      0,
    ]);
    fixture.componentRef.setInput('saving', false);
    await fixture.whenStable();
    button('Save')?.click();
    expect([button('Save')?.getAttribute('aria-busy') ?? null, save.mock.calls.length]).toEqual([
      null,
      1,
    ]);
    expect(el.querySelector('textarea')).not.toBeNull();
  });
});
