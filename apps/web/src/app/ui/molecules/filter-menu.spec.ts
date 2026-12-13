import { CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, signal, viewChild, type TemplateRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { declared } from '../atoms/testing';
import { FilterMenu, type FilterOption } from './filter-menu';
import { ANNOUNCE_DELAY_MS, ANNOUNCER_ID } from '../atoms/announce';

@Component({
  imports: [FilterMenu, CdkMenuTrigger],
  template: `
    <ng-template #glyph let-option
      ><b class="glyph" [attr.data-value]="option.value"></b
    ></ng-template>
    <app-filter-menu #status [label]="text.status" [options]="statuses()" [(values)]="chosen" />
    <app-filter-menu
      #labels
      [label]="text.label"
      [options]="labelOptions"
      [(values)]="tags"
      [searchable]="true"
      [searchLabel]="text.find"
      [notFound]="missing"
    />
    <button type="button" [cdkMenuTriggerFor]="status.menu()" i18n>Status</button>
    <button type="button" [cdkMenuTriggerFor]="labels.menu()" i18n>Label</button>
    <app-filter-menu [label]="text.theme" [options]="[]" [emptyLabel]="text.where" />
  `,
})
class Host {
  readonly chosen = signal<readonly string[]>(['In progress']);
  readonly tags = signal<readonly string[]>(['auth', 'legacy-sync']);
  readonly missing = ['legacy-sync'];
  protected readonly text = {
    status: 'Status',
    label: 'Label',
    find: 'Find a label',
    theme: 'Theme',
    where: 'Nothing to choose from. Add options under Columns on the Ideas list.',
  };
  readonly glyph = viewChild.required<TemplateRef<unknown>>('glyph');
  protected readonly statuses = computed<readonly FilterOption[]>(() => [
    { value: 'To do', label: 'To do', glyph: this.glyph() },
    { value: 'In progress', label: 'In progress' },
    { value: 'Code review', label: 'Code review' },
  ]);
  protected readonly labelOptions: readonly FilterOption[] = [
    { value: 'auth', label: 'auth' },
    { value: 'tablet', label: 'tablet' },
    { value: 'telemetry', label: 'telemetry' },
  ];
}

const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const items = () => [...(menu()?.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]') ?? [])];
const field = () => document.querySelector<HTMLInputElement>('.cdk-overlay-container input');

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const [status, label] = [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'button[aria-haspopup]',
    ),
  ];
  const settle = () => fixture.whenStable();
  const press = async (target: Element | null | undefined, key: string, keyCode: number) => {
    target?.dispatchEvent(
      new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }),
    );
    await settle();
  };
  return { fixture, status, label, settle, press };
}

describe('FilterMenu', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('is a menu of checkbox items named by its label', async () => {
    const { status, press } = await render();
    status?.focus();
    await press(status, 'Enter', 13);
    expect(menu()?.getAttribute('aria-label')).toBe('Status');
    expect(
      items().map((item) => [item.textContent?.trim(), item.getAttribute('aria-checked')]),
    ).toEqual([
      ['To do', 'false'],
      ['In progress', 'true'],
      ['Code review', 'false'],
    ]);
  });

  it('keeps a fixed width and scrolls a long list inside itself, under its search field', async () => {
    const { label, press } = await render();
    label?.focus();
    await press(label, 'Enter', 13);
    const panel = menu()?.parentElement as HTMLElement;
    const item = items()[0] as HTMLElement;
    expect([
      declared(panel, 'inline-size'),
      declared(menu() as HTMLElement, 'max-block-size'),
      declared(menu() as HTMLElement, 'overflow-y'),
      declared(item, 'flex-shrink'),
      field()?.closest('[role="menu"]') ?? null,
      field()?.parentElement === panel ||
        field()?.closest('app-search-field')?.parentElement === panel,
    ]).toEqual([
      'var(--filter-menu-width)',
      'var(--filter-menu-max-height)',
      'auto',
      '0',
      null,
      true,
    ]);
  });

  it('toggles a value with Space and Enter and stays open', async () => {
    const { fixture, status, press } = await render();
    status?.focus();
    await press(status, 'Enter', 13);
    expect(document.activeElement).toBe(items()[0]);
    await press(document.activeElement, ' ', 32);
    expect(fixture.componentInstance.chosen()).toEqual(['In progress', 'To do']);
    expect(menu()).not.toBeNull();
    await press(document.activeElement, 'ArrowDown', 40);
    await press(document.activeElement, 'Enter', 13);
    expect(fixture.componentInstance.chosen()).toEqual(['To do']);
    expect([menu() !== null, items()[1]?.getAttribute('aria-checked')]).toEqual([true, 'false']);
  });

  it('closes with Escape and returns focus to the pill', async () => {
    const { status, press } = await render();
    status?.focus();
    await press(status, 'Enter', 13);
    await press(document.activeElement, 'Escape', 27);
    expect([menu(), document.activeElement]).toEqual([null, status]);
  });

  it('keeps the search field outside the menu role and types into it without moving focus', async () => {
    const { label, settle } = await render();
    label?.click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve));
    const input = field();
    expect([input?.getAttribute('aria-label'), input?.closest('[role="menu"]')]).toEqual([
      'Find a label',
      null,
    ]);
    expect(document.activeElement).toBe(input);
    if (input) input.value = 'ta';
    input?.dispatchEvent(new Event('input', { bubbles: true }));
    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', keyCode: 65, bubbles: true }));
    await settle();
    expect([document.activeElement, menu() !== null]).toEqual([input, true]);
  });

  it('filters the items by the search field and moves into them with Arrow Down', async () => {
    const { label, settle, press } = await render();
    label?.click();
    await settle();
    const input = field();
    if (input) input.value = 'TE';
    input?.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(items().map((item) => item.textContent?.trim())).toEqual(['telemetry']);
    await press(input, 'ArrowDown', 40);
    expect(document.activeElement).toBe(items()[0]);
  });

  it('lists a value no option names as "(not found)" and removes it when unchecked', async () => {
    const { fixture, label, settle } = await render();
    label?.click();
    await settle();
    const lost = items().find((item) => item.textContent?.includes('(not found)'));
    expect([
      lost?.textContent?.replace(/\s+/g, ' ').trim(),
      lost?.getAttribute('aria-checked'),
    ]).toEqual(['legacy-sync (not found)', 'true']);
    lost?.click();
    await settle();
    expect(fixture.componentInstance.tags()).toEqual(['auth']);
  });

  it('has unique ids with two on one page', async () => {
    const { status, label, settle } = await render();
    status?.click();
    await settle();
    const first = menu()?.id;
    document.body.click();
    await settle();
    label?.click();
    await settle();
    expect([first, menu()?.id].every(Boolean)).toBe(true);
    expect(first).not.toBe(menu()?.id);
  });

  it('hides the menu role while the search leaves no item, and says "No match" beside it once, as a status like the select\'s', async () => {
    const { label, settle } = await render();
    label?.click();
    await settle();
    const input = field();
    if (input) input.value = 'zz';
    input?.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    const none = document.querySelector('.cdk-overlay-container .none');
    expect([
      menu()?.hidden,
      none?.textContent?.trim(),
      none?.closest('[role="menu"]'),
      none?.getAttribute('role'),
    ]).toEqual([true, 'No match for “zz”.', null, 'status']);
    // Said once, by the status line alone, as the select's: not again through the page's announcer.
    await new Promise((done) => setTimeout(done, ANNOUNCE_DELAY_MS + 50));
    expect(document.getElementById(ANNOUNCER_ID)?.textContent ?? '').not.toContain('No match');
    if (input) input.value = 'ta';
    input?.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect([menu()?.hidden, document.querySelector('.cdk-overlay-container .none')]).toEqual([
      false,
      null,
    ]);
  });

  it('says its emptyLabel, in place of "Nothing to choose from.", while it has no option at all', async () => {
    const { fixture } = await render();
    const [, , empty] = fixture.debugElement
      .queryAll(By.directive(FilterMenu))
      .map((node) => node.componentInstance as FilterMenu);
    expect(empty?.['none']()).toBe(
      'Nothing to choose from. Add options under Columns on the Ideas list.',
    );
  });

  it('draws an option’s glyph with the option as its context', async () => {
    const { status, settle } = await render();
    status?.click();
    await settle();
    expect(
      [...(menu()?.querySelectorAll('.glyph') ?? [])].map((each) =>
        each.getAttribute('data-value'),
      ),
    ).toEqual(['To do']);
  });

  it('offers a Clear item, when it is given one and something is checked, that unchecks all and closes', async () => {
    @Component({
      imports: [FilterMenu, CdkMenuTrigger],
      template: `
        <app-filter-menu
          #menu
          [label]="text.label"
          [options]="options"
          [(values)]="chosen"
          [clearLabel]="text.clear"
        />
        <button type="button" [cdkMenuTriggerFor]="menu.menu()" i18n>Platforms</button>
      `,
    })
    class Clearable {
      readonly chosen = signal<readonly string[]>(['ios']);
      protected readonly text = { label: 'Platforms', clear: 'Clear' };
      protected readonly options: readonly FilterOption[] = [
        { value: 'ios', label: 'iOS' },
        { value: 'web', label: 'Web' },
      ];
    }
    const fixture = TestBed.createComponent(Clearable);
    await fixture.whenStable();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector('button');
    trigger?.click();
    await fixture.whenStable();
    const clear = menu()?.querySelector<HTMLElement>('[role="menuitem"]');
    expect(clear?.textContent?.trim()).toBe('Clear');
    clear?.click();
    await fixture.whenStable();
    expect([fixture.componentInstance.chosen(), menu()]).toEqual([[], null]);
    // Nothing checked: nothing to clear.
    trigger?.click();
    await fixture.whenStable();
    expect(menu()?.querySelector('[role="menuitem"]')).toBeNull();
  });
});
