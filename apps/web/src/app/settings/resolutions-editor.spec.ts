import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { ResolutionsEditor } from './resolutions-editor';

const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';
const said = () => new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS + 20));

@Component({
  imports: [ResolutionsEditor],
  template: `<app-resolutions-editor
    name="Closed"
    [value]="value()"
    [busy]="busy()"
    [held]="held()"
    [error]="error()"
    (save)="saved.push($event)"
    (cancelled)="cancelled = cancelled + 1"
  />`,
})
class Host {
  readonly value = signal<readonly string[]>(['Duplicate', "Won't do", 'No repro']);
  readonly busy = signal(false);
  readonly held = signal(false);
  readonly error = signal<string | null>(null);
  readonly saved: (readonly string[])[] = [];
  cancelled = 0;
}

async function render(value?: readonly string[]) {
  const fixture = TestBed.createComponent(Host);
  if (value) fixture.componentInstance.value.set(value);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  const fields = () => [...el.querySelectorAll<HTMLInputElement>('input[name="resolution"]')];
  const values = () => fields().map((field) => field.value);
  const adding = () => el.querySelector<HTMLInputElement>('input[name="new-resolution"]');
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) =>
        (node.getAttribute('aria-label') ?? node.textContent)?.replace(/\s+/g, ' ').trim() === name,
    );
  const type = async (field: HTMLInputElement | null | undefined, value: string) => {
    if (!field) throw new Error('no field');
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  return {
    fixture,
    el,
    host: fixture.componentInstance,
    settle,
    fields,
    values,
    adding,
    button,
    type,
  };
}

describe('ResolutionsEditor', () => {
  it('lists the resolutions as fields named by their place, under "Resolutions of Closed"', async () => {
    const { el, values, fields } = await render();
    expect(
      el.querySelector('[role="group"]')?.getAttribute('aria-label') ?? el.textContent,
    ).toContain('Resolutions of Closed');
    expect(values()).toEqual(['Duplicate', "Won't do", 'No repro']);
    expect(fields().map((field) => field.labels?.[0]?.textContent?.trim())).toEqual([
      'Resolution 1',
      'Resolution 2',
      'Resolution 3',
    ]);
  });

  it('adds, renames, removes and moves one, and saves the whole list', async () => {
    const { host, fields, values, adding, button, type, settle } = await render();
    await type(adding(), '  Cannot reproduce  ');
    button('Add')?.click();
    await settle();
    expect(values()).toEqual(['Duplicate', "Won't do", 'No repro', 'Cannot reproduce']);
    // The add field is cleared and keeps the focus, for the next one.
    expect(adding()?.value).toBe('');
    expect(document.activeElement).toBe(adding());
    await type(fields()[1], 'Will not do');
    button('Remove No repro')?.click();
    await settle();
    expect(values()).toEqual(['Duplicate', 'Will not do', 'Cannot reproduce']);
    // The removed field's place goes to the next one.
    expect(document.activeElement).toBe(fields()[2]);
    button('Move Cannot reproduce up')?.click();
    await settle();
    expect(values()).toEqual(['Duplicate', 'Cannot reproduce', 'Will not do']);
    expect(document.activeElement).toBe(button('Move Cannot reproduce up'));
    button('Save')?.click();
    await settle();
    expect(host.saved).toEqual([['Duplicate', 'Cannot reproduce', 'Will not do']]);
  });

  it('moves focus to the other Move button when the pressed one is gone', async () => {
    const { button, settle } = await render();
    button("Move Won't do up")?.click();
    await settle();
    // Won't do is first now: it has no Move up.
    expect(button("Move Won't do up")).toBeUndefined();
    expect(document.activeElement).toBe(button("Move Won't do down"));
  });

  it('says "Each resolution once." for two in any case, marks the second and sends nothing', async () => {
    const { host, fields, adding, button, type, settle, el } = await render();
    await type(adding(), 'duplicate');
    button('Add')?.click();
    await settle();
    button('Save')?.click();
    await settle();
    expect(host.saved).toEqual([]);
    const second = fields()[3];
    expect(second?.getAttribute('aria-invalid')).toBe('true');
    expect(fields()[0]?.getAttribute('aria-invalid')).not.toBe('true');
    expect(el.textContent).toContain('Each resolution once.');
    expect(document.activeElement).toBe(second);
    await type(second, 'Duplicate of another');
    expect(el.textContent).not.toContain('Each resolution once.');
  });

  it('drops emptied fields on Save, and adds nothing empty', async () => {
    const { host, fields, values, adding, button, type, settle } = await render();
    await type(adding(), '   ');
    button('Add')?.click();
    await settle();
    expect(values()).toHaveLength(3);
    await type(fields()[2], '  ');
    button('Save')?.click();
    await settle();
    expect(host.saved).toEqual([['Duplicate', "Won't do"]]);
  });

  it('allows at most 20: Add is held with its reason', async () => {
    const twenty = Array.from({ length: 20 }, (_, n) => `Reason ${n + 1}`);
    const { el, button, adding, type, values, settle } = await render(twenty);
    const add = button('Add');
    expect(add?.getAttribute('aria-disabled')).toBe('true');
    const reason = el.querySelector(`#${add?.getAttribute('aria-describedby') ?? 'none'}`);
    expect(reason?.textContent?.trim()).toBe('At most 20 resolutions.');
    await type(adding(), 'One more');
    add?.click();
    await settle();
    expect(values()).toHaveLength(20);
  });

  it('cancels with Cancel and with Escape, sending nothing', async () => {
    const { host, button, fields, settle } = await render();
    button('Cancel')?.click();
    await settle();
    fields()[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(host.cancelled).toBe(2);
    expect(host.saved).toEqual([]);
  });

  it('holds every control while the list is saved, Save busy, and ignores Escape meanwhile', async () => {
    const { fixture, host, button, fields, settle } = await render();
    fixture.componentInstance.busy.set(true);
    await settle();
    expect(button('Save')?.getAttribute('aria-busy')).toBe('true');
    expect(button('Cancel')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('Remove Duplicate')?.getAttribute('aria-disabled')).toBe('true');
    button('Remove Duplicate')?.click();
    fields()[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    button('Save')?.click();
    await settle();
    expect(fields()).toHaveLength(3);
    expect(host.cancelled).toBe(0);
    expect(host.saved).toEqual([]);
  });

  it('shows the server’s sentence for the list and focuses the first field', async () => {
    const { fixture, el, fields, settle } = await render();
    fixture.componentInstance.error.set('Only done statuses take resolutions.');
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(el.textContent).toContain('Only done statuses take resolutions.');
    expect(document.activeElement).toBe(fields()[0]);
  });

  it('puts focus on the first field when it opens, and on the add field when there is none', async () => {
    const first = await render();
    expect(document.activeElement).toBe(first.fields()[0]);
    first.fixture.destroy();
    const empty = await render([]);
    expect(document.activeElement).toBe(empty.adding());
  });

  it('says "Each resolution once." when Save is asked from the repeated field, which has focus already', async () => {
    const { host, fields, type, settle, el } = await render();
    const second = fields()[1];
    await type(second, 'duplicate');
    second?.focus();
    el.querySelector('form')?.requestSubmit();
    await settle();
    await said();
    expect(host.saved).toEqual([]);
    expect(document.activeElement).toBe(second);
    expect(second?.getAttribute('aria-invalid')).toBe('true');
    expect(announced()).toBe('Each resolution once.');
  });

  it('says the server’s sentence once, as it shows it', async () => {
    const { fixture, settle } = await render();
    fixture.componentInstance.error.set('Only done statuses take resolutions.');
    await settle();
    await said();
    expect(announced()).toBe('Only done statuses take resolutions.');
  });

  it('says where a moved resolution went, as the reorder list does', async () => {
    const { button, settle } = await render();
    button('Move No repro up')?.click();
    await settle();
    await said();
    expect(announced()).toBe('No repro moved to position 2.');
  });

  it('reads the stored list once: an emptied list stays empty when the settings answer again', async () => {
    const { fixture, button, values, settle } = await render();
    for (const name of ['Duplicate', "Won't do", 'No repro']) {
      button(`Remove ${name}`)?.click();
      await settle();
    }
    expect(values()).toEqual([]);
    // Another command's answer brings the same list in a new array.
    fixture.componentInstance.value.set(['Duplicate', "Won't do", 'No repro']);
    await settle();
    expect(values()).toEqual([]);
  });

  it('holds Save and Cancel while another command of the page runs, sending nothing', async () => {
    const { fixture, host, button, settle } = await render();
    fixture.componentInstance.held.set(true);
    await settle();
    expect(button('Save')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('Save')?.getAttribute('aria-busy')).toBeNull();
    expect(button('Cancel')?.getAttribute('aria-disabled')).toBe('true');
    button('Save')?.click();
    await settle();
    expect(host.saved).toEqual([]);
  });
});
