import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SearchField } from './search-field';

@Component({
  imports: [SearchField],
  template: `
    <app-search-field [label]="text.people" [(value)]="query" />
    <app-search-field [label]="text.person" size="md" [(value)]="other" />
  `,
})
class Host {
  readonly query = signal('');
  readonly other = signal('jan');
  protected readonly text = { people: 'Find by name or email', person: 'Find a person' };
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [wide, compact] = [...el.querySelectorAll<HTMLInputElement>('input')];
  return { fixture, el, wide, compact, settle: () => fixture.whenStable() };
}

describe('SearchField', () => {
  it('is a search box named by its label, which is also its placeholder', async () => {
    const { wide } = await render();
    expect([
      wide?.type,
      wide?.getAttribute('aria-label'),
      wide?.placeholder,
      wide?.closest('[role="search"]'),
    ]).toEqual(['search', 'Find by name or email', 'Find by name or email', null]);
  });

  it('writes what is typed to its value, and shows a value set from outside', async () => {
    const { fixture, wide, compact, settle } = await render();
    if (wide) wide.value = 'Pio';
    wide?.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(fixture.componentInstance.query()).toBe('Pio');
    expect(compact?.value).toBe('jan');
  });

  it('shows Clear search only while there is text, clears and keeps focus in the field', async () => {
    const { fixture, el, wide, settle } = await render();
    const clear = () =>
      [...el.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.getAttribute('aria-label') === 'Clear search',
      );
    expect(clear()).toBeUndefined();
    fixture.componentInstance.query.set('xyz');
    await settle();
    clear()?.click();
    await settle();
    expect([fixture.componentInstance.query(), wide?.value, document.activeElement]).toEqual([
      '',
      '',
      wide,
    ]);
    expect(clear()).toBeUndefined();
  });

  it('has no clear button in the compact size', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('app-search-field')[1]?.querySelector('button')).toBeNull();
  });

  it('focuses its field when asked', async () => {
    const { fixture, compact } = await render();
    const field = fixture.debugElement.queryAll(By.directive(SearchField))[1]
      ?.componentInstance as SearchField;
    field.focus();
    expect(document.activeElement).toBe(compact);
  });
});
