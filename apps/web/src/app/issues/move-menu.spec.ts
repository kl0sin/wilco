import { CdkMenuTrigger } from '@angular/cdk/menu';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MoveMenu, type MoveItem } from './move-menu';

const ITEMS: MoveItem[] = [
  { label: 'Code review', glyph: 'review', group: 0 },
  { label: 'Move up', icon: 'arrow-up', group: 1 },
  { label: 'To the top', icon: 'to-top', group: 1 },
  { label: 'Back to the backlog', icon: 'backlog', group: 2 },
];

@Component({
  imports: [CdkMenuTrigger, MoveMenu],
  template: `<button type="button" [cdkMenuTriggerFor]="menu" i18n>Move FLT-449</button>
    <ng-template #menu
      ><app-move-menu [items]="items" (picked)="picked.push($event)"
    /></ng-template>`,
})
class Host {
  readonly items = ITEMS;
  readonly picked: number[] = [];
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

describe('MoveMenu', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('names the menu by its Move to heading, draws a glyph or an icon per item and a separator between groups, and emits the index picked', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    await fixture.whenStable();
    const menu = document.querySelector('[role="menu"]');
    const heading = document.getElementById(menu?.getAttribute('aria-labelledby') ?? '');
    expect(words(heading)).toBe('Move to');
    const items = [...(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    expect(items.map(words)).toEqual(ITEMS.map((item) => item.label));
    expect(items[0]?.querySelector('app-status-glyph')).not.toBeNull();
    expect(items[1]?.querySelector('app-icon')).not.toBeNull();
    expect(menu?.querySelectorAll('[role="separator"]')).toHaveLength(2);
    items[2]?.click();
    expect(fixture.componentInstance.picked).toEqual([2]);
  });

  it('finds an item by typing in its search field, heads its groups and says its hint (the grouped backlog)', async () => {
    @Component({
      imports: [CdkMenuTrigger, MoveMenu],
      template: `<button type="button" [cdkMenuTriggerFor]="menu" i18n>Move FLT-2</button>
        <ng-template #menu
          ><app-move-menu
            [items]="items"
            searchLabel="Find a sprint or an epic"
            i18n-searchLabel
            hint="Into an epic keeps its place in your order."
            i18n-hint
            (picked)="picked.push($event)"
        /></ng-template>`,
    })
    class Grouped {
      readonly items: MoveItem[] = [
        { label: 'Move up', icon: 'arrow-up', group: 0 },
        { label: 'Sprint 14 · active', icon: 'sprint', group: 1, section: 'Into a sprint' },
        {
          label: 'Depot handover',
          epic: { key: 'FLT-212', title: 'Depot handover', color: 'moss' },
          meta: 'FLT-212',
          group: 2,
          section: 'Into an epic',
        },
        { label: 'No epic', icon: 'backlog', group: 2 },
      ];
      readonly picked: number[] = [];
    }
    const fixture = TestBed.createComponent(Grouped);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    await fixture.whenStable();
    const panel = document.querySelector('[role="menu"]')?.closest('.wl-menu-panel');
    const items = () => [...(panel?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    expect([...(panel?.querySelectorAll('.section') ?? [])].map(words)).toEqual([
      'Into a sprint',
      'Into an epic',
    ]);
    expect(words(panel?.querySelector('.hint'))).toBe(
      'Into an epic keeps its place in your order.',
    );
    expect(items()[2]?.querySelector('app-epic-tag')).not.toBeNull();
    const field = panel?.querySelector<HTMLInputElement>('input[type="search"]');
    expect(field?.getAttribute('aria-label')).toBe('Find a sprint or an epic');
    field!.value = 'depot';
    field!.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(items().map(words)).toEqual(['Depot handover FLT-212']);
    items()[0]?.click();
    expect(fixture.componentInstance.picked).toEqual([2]);
  });
});
