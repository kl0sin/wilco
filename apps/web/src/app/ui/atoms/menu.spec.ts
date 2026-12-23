import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from './menu';

@Component({
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, MenuPanel, MenuItem],
  template: `
    <button type="button" [cdkMenuTriggerFor]="menu" [cdkMenuPosition]="positions" i18n>
      More for Piotr
    </button>
    <ng-template #menu>
      <div cdkMenu appMenuPanel>
        <button type="button" cdkMenuItem appMenuItem i18n>Enable Piotr</button>
        <button type="button" cdkMenuItem appMenuItem tone="danger" i18n>Disable Piotr…</button>
      </div>
    </ng-template>
  `,
})
class Host {
  protected readonly positions = MENU_POSITIONS;
}

const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const items = () => [...(menu()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const trigger = (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLElement;
  const settle = () => fixture.whenStable();
  const press = async (target: Element | null | undefined, key: string, keyCode: number) => {
    target?.dispatchEvent(
      new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }),
    );
    await settle();
  };
  return { trigger, settle, press };
}

describe('MenuPanel and MenuItem', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('gives a CDK menu the panel look and its items the item look', async () => {
    const { trigger, settle } = await render();
    trigger.click();
    await settle();
    expect(menu()?.classList.contains('wl-menu-panel')).toBe(true);
    expect(items().map((item) => item.classList.contains('wl-menu-item'))).toEqual([true, true]);
  });

  it('paints a danger item from its token and keeps its text as the name', async () => {
    const { trigger, settle } = await render();
    trigger.click();
    await settle();
    const [plain, danger] = items();
    expect([
      plain?.classList.contains('wl-menu-item--danger'),
      danger?.classList.contains('wl-menu-item--danger'),
      danger?.textContent?.trim(),
      danger?.getAttribute('aria-label'),
    ]).toEqual([false, true, 'Disable Piotr…', null]);
  });

  it('keeps the CDK roles (menu, menuitem) and the keyboard (arrows, Escape returns focus)', async () => {
    const { trigger, press } = await render();
    trigger.focus();
    await press(trigger, 'Enter', 13);
    expect(menu()).not.toBeNull();
    expect(items().map((item) => item.getAttribute('role'))).toEqual(['menuitem', 'menuitem']);
    expect(document.activeElement).toBe(items()[0]);
    await press(document.activeElement, 'ArrowDown', 40);
    expect(document.activeElement).toBe(items()[1]);
    await press(document.activeElement, 'Escape', 27);
    expect([menu(), document.activeElement]).toEqual([null, trigger]);
  });

  it('opens under the trigger at its end, and above it when there is no room', () => {
    expect(MENU_POSITIONS.map((p) => [p.originX, p.originY, p.overlayX, p.overlayY])).toEqual([
      ['end', 'bottom', 'end', 'top'],
      ['end', 'top', 'end', 'bottom'],
    ]);
  });
});

const SORTS = [
  'Person, A to Z',
  'Person, Z to A',
  'Role',
  'Joined, newest first',
  'Joined, oldest first',
  'Last active',
];

const GROUPS = ['No groups', 'Group by status'];

@Component({
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuGroup, CdkMenuItemRadio, MenuPanel, MenuItem],
  template: `
    <button type="button" [cdkMenuTriggerFor]="menu" i18n>View</button>
    <ng-template #menu>
      <div appMenuPanel>
        <div cdkMenu>
          <div cdkMenuGroup>
            @for (group of groups; track group) {
              <button
                type="button"
                cdkMenuItemRadio
                appMenuItem
                [cdkMenuItemChecked]="group === groups[0]"
              >
                {{ group }}
              </button>
            }
          </div>
          <div cdkMenuGroup>
            @for (sort of sorts; track sort) {
              <button
                type="button"
                cdkMenuItemRadio
                appMenuItem
                [cdkMenuItemChecked]="sort === chosen()"
              >
                {{ sort }}
              </button>
            }
          </div>
        </div>
      </div>
    </ng-template>
  `,
})
class SortHost {
  protected readonly groups = GROUPS;
  protected readonly sorts = SORTS;
  readonly chosen = signal(SORTS[0]!);
}

// R2-2: a Sort of twelve at 390 opened on its first item with the chosen one out of sight.
describe('MenuPanel with a chosen item', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('opens on a chosen item that lies past the panel’s end, by click or by key, though a chosen Group above it is in view; on the first item when every chosen one is in view', async () => {
    // The panel shows four items of 40 px, the two groups' first: the fifth on lies past its end.
    const rect = HTMLElement.prototype.getBoundingClientRect;
    const ITEMS = [...GROUPS, ...SORTS];
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains('wl-menu-panel')) return new DOMRect(0, 100, 200, 160);
      const at = this.matches('[role="menuitemradio"]')
        ? ITEMS.indexOf(this.textContent?.trim() ?? '')
        : -1;
      return at < 0 ? rect.call(this) : new DOMRect(0, 100 + at * 40, 200, 40);
    });
    const fixture = TestBed.createComponent(SortHost);
    await fixture.whenStable();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    const focused = () => document.activeElement?.textContent?.trim();
    const opened = [];
    for (const [chosen, how] of [
      ['Joined, oldest first', 'click'],
      ['Last active', 'Enter'],
      ['Person, Z to A', 'click'],
    ] as const) {
      fixture.componentInstance.chosen.set(chosen);
      await fixture.whenStable();
      if (how === 'click') trigger.click();
      else {
        trigger.focus();
        trigger.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            keyCode: 13,
            bubbles: true,
            cancelable: true,
          }),
        );
      }
      await fixture.whenStable();
      opened.push(focused());
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          keyCode: 27,
          bubbles: true,
          cancelable: true,
        }),
      );
      await fixture.whenStable();
    }
    expect(opened).toEqual(['Joined, oldest first', 'Last active', 'No groups']);
  });
});

@Component({
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, MenuHeld],
  template: `
    <button type="button" [cdkMenuTriggerFor]="menu" [appMenuHeld]="held()" i18n>
      More for Piotr
    </button>
    <ng-template #menu>
      <div cdkMenu><button type="button" cdkMenuItem i18n>Enable Piotr</button></div>
    </ng-template>
  `,
})
class HeldHost {
  readonly held = signal(false);
}

describe('MenuHeld', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('opens nothing while held, by click or by key, and keeps the menu bound (aria-expanded false, never a stale aria-controls alone)', async () => {
    const fixture = TestBed.createComponent(HeldHost);
    await fixture.whenStable();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLElement;
    const key = (name: string, keyCode: number) =>
      trigger.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, keyCode, bubbles: true, cancelable: true }),
      );
    trigger.click();
    await fixture.whenStable();
    expect(menu()).not.toBeNull();
    // Closed again: CDK keeps naming the menu in aria-controls.
    trigger.click();
    await fixture.whenStable();
    expect(menu()).toBeNull();
    fixture.componentInstance.held.set(true);
    await fixture.whenStable();
    trigger.click();
    key('ArrowDown', 40);
    key('ArrowUp', 38);
    key('Enter', 13);
    key(' ', 32);
    await fixture.whenStable();
    expect(menu()).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    fixture.componentInstance.held.set(false);
    await fixture.whenStable();
    key('ArrowDown', 40);
    await fixture.whenStable();
    expect(menu()).not.toBeNull();
  });
});
