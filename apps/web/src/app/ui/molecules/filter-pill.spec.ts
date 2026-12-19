import { CdkMenu, CdkMenuItem } from '@angular/cdk/menu';
import { OverlayRef } from '@angular/cdk/overlay';
import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PersonRef } from '@wilco/contracts';
import { FilterPill } from './filter-pill';

const ANNA: PersonRef = {
  id: '019aa0c0-0000-7000-8000-000000000001',
  name: 'Anna K.',
  image: null,
};
const PIOTR: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const JAN: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null };
const TOM: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Tom R.', image: null };

@Component({
  imports: [FilterPill, CdkMenu, CdkMenuItem],
  template: `
    <ng-template #menu>
      <div cdkMenu aria-label="Choices" i18n-aria-label>
        <button type="button" cdkMenuItem i18n>One</button>
      </div>
    </ng-template>
    <app-filter-pill
      id="plain"
      [label]="text.status"
      [clearLabel]="text.clearStatus"
      [values]="values()"
      [menu]="menu"
      (cleared)="cleared = cleared + 1"
      (opened)="opened.push('plain')"
    />
    <app-filter-pill
      id="group"
      [label]="text.assignee"
      [values]="assignees()"
      [faces]="faces()"
      [menu]="menu"
      (toggled)="toggled.push($event)"
      (opened)="opened.push('group')"
    />
  `,
})
class Host {
  readonly pill = viewChild.required(FilterPill);
  readonly values = signal<readonly string[]>([]);
  readonly assignees = signal<readonly string[]>([]);
  readonly faces = signal<readonly { person: PersonRef; pressed: boolean; label?: string }[]>([
    { person: ANNA, pressed: true, label: 'Me' },
    { person: PIOTR, pressed: false },
  ]);
  cleared = 0;
  readonly toggled: string[] = [];
  readonly opened: string[] = [];
  protected readonly text = {
    status: 'Status',
    assignee: 'Assignee',
    clearStatus: 'Clear the status filter',
  };
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const plain = () => el.querySelector<HTMLElement>('#plain') as HTMLElement;
  const group = () => el.querySelector<HTMLElement>('#group') as HTMLElement;
  const buttons = (host: HTMLElement) => [...host.querySelectorAll<HTMLButtonElement>('button')];
  return { fixture, el, plain, group, buttons, settle: () => fixture.whenStable() };
}

const menu = () => document.querySelector('[role="menu"]');

describe('FilterPill', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('is a button that opens its menu, named by the label alone when inactive', async () => {
    const { plain, buttons, settle } = await render();
    const [open, ...rest] = buttons(plain());
    expect([
      open?.getAttribute('aria-label'),
      open?.getAttribute('aria-haspopup'),
      open?.textContent?.trim(),
      rest.length,
    ]).toEqual(['Status', 'menu', 'Status', 0]);
    open?.click();
    await settle();
    expect(menu()).not.toBeNull();
  });

  it('names the active values in full and shows two and "+N"', async () => {
    const { fixture, plain, buttons, settle } = await render();
    fixture.componentInstance.values.set(['Bug', 'Story', 'Task', 'Epic']);
    await settle();
    const [open] = buttons(plain());
    expect(open?.getAttribute('aria-label')).toBe('Status: Bug, Story +2 more: Task, Epic');
    expect(open?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Status: Bug, Story +2');
    fixture.componentInstance.values.set(['In progress', 'Code review']);
    await settle();
    expect(open?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Status: In progress, Code review');
  });

  it('shows a clear button only while active and emits cleared', async () => {
    const { fixture, plain, buttons, settle } = await render();
    expect(buttons(plain()).length).toBe(1);
    fixture.componentInstance.values.set(['Bug']);
    await settle();
    const clear = buttons(plain())[1];
    // The page's whole sentence, never one built by lower-casing the label in code.
    expect(clear?.getAttribute('aria-label')).toBe('Clear the status filter');
    clear?.click();
    expect(fixture.componentInstance.cleared).toBe(1);
  });

  it('renders a group of pressed face toggles named "Show issues assigned to Piotr" and emits toggled', async () => {
    const { fixture, group, settle } = await render();
    const role = group().querySelector('[role="group"]');
    expect(role?.getAttribute('aria-label')).toBe('Assignee');
    const toggles = [...group().querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
    expect(
      toggles.map((toggle) => [
        toggle.getAttribute('aria-label'),
        toggle.getAttribute('aria-pressed'),
      ]),
    ).toEqual([
      ['Show issues assigned to Me', 'true'],
      ['Show issues assigned to Piotr', 'false'],
    ]);
    // The word beside a face ("Me") is shown and is in the name, so what is seen is what is said.
    expect(toggles[0]?.textContent?.trim()).toBe('Me');
    toggles[1]?.click();
    await settle();
    expect(fixture.componentInstance.toggled).toEqual([PIOTR.id]);
  });

  it('lets a person’s name beside a face give way, and keeps a word like "Me" whole (flow fixes review B1)', async () => {
    const { fixture, group, settle } = await render();
    const long = 'Olek Bartłomiejczyk-Wiśniewski';
    fixture.componentInstance.faces.set([
      { person: ANNA, pressed: true, label: 'Me' },
      { person: { ...PIOTR, name: long }, pressed: true, label: long },
    ]);
    await settle();
    const toggles = [...group().querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
    expect(
      toggles.map((toggle) => [toggle.textContent?.trim(), toggle.classList.contains('named')]),
    ).toEqual([
      ['Me', false],
      [long, true],
    ]);
    // The whole name stays in the toggle's name when the word is cut.
    expect(toggles[1]?.getAttribute('aria-label')).toBe(`Show issues assigned to ${long}`);
  });

  it('names the group pill’s menu button like a pill, with its values', async () => {
    const { fixture, group, settle } = await render();
    const chevron = () => group().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
    expect(chevron()?.getAttribute('aria-label')).toBe('Assignee');
    fixture.componentInstance.assignees.set(['Anna K.', 'Piotr']);
    await settle();
    expect(chevron()?.getAttribute('aria-label')).toBe('Assignee: Anna K., Piotr');
    chevron()?.click();
    await settle();
    expect(menu()).not.toBeNull();
  });

  it('shows three faces at most, then "+N" for the others', async () => {
    const { fixture, group, settle } = await render();
    fixture.componentInstance.faces.set(
      [ANNA, PIOTR, JAN, TOM].map((person) => ({ person, pressed: true })),
    );
    await settle();
    const toggles = group().querySelectorAll('button[aria-pressed]');
    expect([toggles.length, toggles[0]?.getAttribute('aria-label')]).toEqual([
      3,
      'Show issues assigned to Anna K.',
    ]);
    expect(group().textContent).toContain('+1');
  });

  it('never shows a count', async () => {
    const { fixture, el, settle } = await render();
    fixture.componentInstance.values.set(['In progress']);
    await settle();
    // "+N" only counts chosen values past the two shown; nothing else is a number.
    expect(el.textContent?.match(/\d/)).toBeNull();
  });

  it('cuts a long value with an ellipsis and keeps the full name', async () => {
    const { fixture, plain, buttons, settle } = await render();
    const long = 'x'.repeat(100);
    fixture.componentInstance.values.set([long]);
    await settle();
    const [open] = buttons(plain());
    expect(open?.getAttribute('aria-label')).toBe(`Status: ${long}`);
    expect(open?.querySelector('.values')?.textContent?.trim()).toBe(long);
  });

  it('tells when its menu opens, from the plain pill and from the group’s chevron, and not when it closes', async () => {
    const { fixture, plain, group, buttons, settle } = await render();
    buttons(plain())[0]?.click();
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 }));
    buttons(plain())[0]?.click();
    await settle();
    buttons(group()).at(-1)?.click();
    await settle();
    expect(fixture.componentInstance.opened).toEqual(['plain', 'group']);
  });

  it('places its open menu again when asked, from the first position that fits (its items arrived and it grew)', async () => {
    const { fixture, plain, buttons, settle } = await render();
    buttons(plain())[0]?.click();
    await settle();
    const update = vi.spyOn(OverlayRef.prototype, 'updatePositionStrategy');
    fixture.componentInstance.pill().reposition();
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('is a pressed toggle with its own glyph and no menu when given pressed (the board’s changed filter)', async () => {
    @Component({
      imports: [FilterPill],
      template: `<app-filter-pill
        [label]="label"
        [pressed]="on()"
        (pressedChange)="asked.push($event)"
        ><span pillGlyph class="glyph">*</span></app-filter-pill
      >`,
    })
    class Toggle {
      protected readonly label = 'Changed since my last visit';
      readonly on = signal(false);
      readonly asked: boolean[] = [];
    }
    const fixture = TestBed.createComponent(Toggle);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector('button') as HTMLButtonElement;
    expect([
      el.querySelectorAll('button').length,
      button.getAttribute('aria-pressed'),
      button.hasAttribute('aria-haspopup'),
      button.textContent?.replace(/\s+/g, ' ').trim(),
      button.querySelector('.glyph') !== null,
      el.querySelector('.pill')?.classList.contains('on'),
    ]).toEqual([1, 'false', false, '*Changed since my last visit', true, false]);
    button.click();
    fixture.componentInstance.on.set(true);
    await fixture.whenStable();
    expect(fixture.componentInstance.asked).toEqual([true]);
    // Pressed: the active pill's ring and a check, so the state never rests on colour.
    expect([
      button.getAttribute('aria-pressed'),
      el.querySelector('.pill')?.classList.contains('on'),
      button.querySelector('app-icon') !== null,
    ]).toEqual(['true', true, true]);
  });
});
