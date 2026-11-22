import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { QuickAdd } from './quick-add';

@Component({
  imports: [QuickAdd],
  template: `<app-quick-add [busy]="busy()" (add)="added.push($event)"
    ><span quickAddSaid>{{ said() }}</span></app-quick-add
  >`,
})
class Host {
  readonly busy = signal(false);
  readonly said = signal('');
  readonly added: string[] = [];
  readonly quickAdd = viewChild.required(QuickAdd);
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = el.querySelector('input') as HTMLInputElement;
  const type = (text: string) => {
    field.value = text;
    field.dispatchEvent(new Event('input'));
  };
  const enter = () =>
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  return { fixture, el, field, type, enter, host: fixture.componentInstance };
}

describe('QuickAdd', () => {
  it('emits the trimmed title on Enter and nothing for a blank one', async () => {
    const { type, enter, host } = await render();
    type('   ');
    enter();
    type('  Dark map style  ');
    enter();
    expect(host.added).toEqual(['Dark map style']);
  });

  it('keeps what was typed while busy, sends nothing more, and clears only when told', async () => {
    const { fixture, field, type, enter, host } = await render();
    type('Dark map style');
    host.busy.set(true);
    await fixture.whenStable();
    enter();
    expect(host.added).toEqual([]);
    expect([field.value, field.getAttribute('aria-busy')]).toEqual(['Dark map style', 'true']);
    host.busy.set(false);
    await fixture.whenStable();
    expect(field.getAttribute('aria-busy')).toBeNull();
    // Not what the person typed meanwhile.
    host.quickAdd().clear('Crew switcher');
    expect(field.value).toBe('Dark map style');
    host.quickAdd().clear('Dark map style');
    expect(field.value).toBe('');
  });

  it('says what the page gives it politely, under the field, and keeps the region while it is empty', async () => {
    const { fixture, el, host } = await render();
    const region = () => el.querySelector('[role="status"]') as HTMLElement;
    expect(region()).not.toBeNull();
    expect(region().textContent?.trim()).toBe('');
    host.said.set('Added FLT-7.');
    await fixture.whenStable();
    expect(region().textContent?.trim()).toBe('Added FLT-7.');
  });

  it('is named by its label, also as its placeholder, and keeps a title in its length', async () => {
    const { field } = await render();
    expect([
      field.getAttribute('aria-label'),
      field.getAttribute('placeholder'),
      field.maxLength,
      field.getAttribute('autocomplete'),
    ]).toEqual(['Add an issue, press Enter', 'Add an issue, press Enter', 255, 'off']);
  });

  it('draws the plus inside the field, hidden from assistive technology', async () => {
    const { el } = await render();
    expect(el.querySelector('label app-icon')?.getAttribute('aria-hidden')).toBe('true');
  });
});
