import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldGroup } from './field-group';

@Component({
  imports: [FieldGroup],
  template: `
    <app-field-group [legend]="legend" [error]="error()">
      <label><input type="checkbox" /><span i18n>Fleet</span></label>
    </app-field-group>
    <app-field-group [legend]="legend" [error]="error()">
      <label><input type="checkbox" /><span i18n>Operations</span></label>
    </app-field-group>
  `,
})
class Host {
  protected readonly legend = 'Projects';
  readonly error = signal<string | null>(null);
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const groups = [...el.querySelectorAll('fieldset')];
  const described = (group: Element | undefined) =>
    (group?.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent?.trim());
  return { fixture, el, groups, described };
}

describe('FieldGroup', () => {
  it('is a fieldset named by its legend, around what it is given', async () => {
    const { groups } = await render();
    expect(groups.map((group) => group.querySelector('legend')?.textContent?.trim())).toEqual([
      'Projects',
      'Projects',
    ]);
    expect(groups[0]?.querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(groups[0]?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('shows its error under the controls and is described by it, each group by its own', async () => {
    const { fixture, groups, described } = await render();
    fixture.componentInstance.error.set('Choose at least one project.');
    await fixture.whenStable();
    expect(described(groups[0])).toEqual(['Choose at least one project.']);
    expect(described(groups[1])).toEqual(['Choose at least one project.']);
    expect(groups[0]?.getAttribute('aria-describedby')).not.toBe(
      groups[1]?.getAttribute('aria-describedby'),
    );
    expect(groups[0]?.lastElementChild?.textContent?.trim()).toBe('Choose at least one project.');
    fixture.componentInstance.error.set(null);
    await fixture.whenStable();
    expect(groups[0]?.hasAttribute('aria-describedby')).toBe(false);
    expect(groups[0]?.textContent).not.toContain('Choose');
  });
});
