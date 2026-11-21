import { Directionality } from '@angular/cdk/bidi';
import { Component, signal } from '@angular/core';
import { EMPTY } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { Segmented } from './segmented';

@Component({
  imports: [Segmented],
  template: `
    <app-segmented #clients [label]="text.clients" [options]="clientOptions" [(value)]="client" />
    @for (option of clientOptions; track option.value) {
      <div
        role="tabpanel"
        [id]="clients.tabPanelId(option.value)"
        [attr.aria-labelledby]="clients.tabId(option.value)"
        [hidden]="client() !== option.value"
      >
        {{ option.label }}
      </div>
    }
    <app-segmented [label]="text.show" [options]="showOptions" [(value)]="show" />
  `,
})
class Host {
  readonly client = signal('claude');
  readonly show = signal('everything');
  protected readonly text = { clients: 'Assistant', show: 'Show' };
  protected readonly clientOptions = [
    { value: 'claude', label: 'Claude Code' },
    { value: 'codex', label: 'Codex' },
  ];
  protected readonly showOptions = [
    { value: 'everything', label: 'Everything' },
    { value: 'comments', label: 'Comments' },
    { value: 'history', label: 'History' },
  ];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [first, second] = [...el.querySelectorAll<HTMLElement>('[role="tablist"]')];
  const tabs = (list: HTMLElement | undefined) => [
    ...(list?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []),
  ];
  const state = (list: HTMLElement | undefined) =>
    tabs(list).map((tab) => [
      tab.textContent?.trim(),
      tab.getAttribute('aria-selected'),
      tab.getAttribute('tabindex'),
    ]);
  // ListKeyManager-style handlers read keyCode as well as key.
  const press = async (tab: Element | undefined, key: string, keyCode: number) => {
    tab?.dispatchEvent(
      new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
  };
  return { fixture, el, first, second, tabs, state, press };
}

describe('Segmented', () => {
  it('is a tablist of tabs named by its label, the chosen one selected and alone in the tab order', async () => {
    const { first, state } = await render();
    expect(first?.getAttribute('aria-label')).toBe('Assistant');
    expect(state(first)).toEqual([
      ['Claude Code', 'true', '0'],
      ['Codex', 'false', '-1'],
    ]);
  });

  it('moves and selects with the arrow keys, Home and End, wrapping at the ends, and takes focus along', async () => {
    const { fixture, second, tabs, state, press } = await render();
    const [everything, comments, history] = tabs(second);
    everything?.focus();
    await press(everything, 'ArrowRight', 39);
    expect(state(second).map((tab) => tab[1])).toEqual(['false', 'true', 'false']);
    expect(document.activeElement).toBe(comments);
    await press(comments, 'End', 35);
    expect(document.activeElement).toBe(history);
    await press(history, 'ArrowRight', 39);
    expect(fixture.componentInstance.show()).toBe('everything');
    expect(document.activeElement).toBe(everything);
    await press(everything, 'ArrowLeft', 37);
    expect(fixture.componentInstance.show()).toBe('history');
    await press(history, 'Home', 36);
    expect(fixture.componentInstance.show()).toBe('everything');
    // Down and Up move too: a person may reach for either pair.
    await press(everything, 'ArrowDown', 40);
    expect(fixture.componentInstance.show()).toBe('comments');
    await press(comments, 'ArrowUp', 38);
    expect(fixture.componentInstance.show()).toBe('everything');
  });

  it('binds value both ways, a click selects, and each panel is named by its tab', async () => {
    const { fixture, el, first, tabs, state } = await render();
    tabs(first)[1]?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.client()).toBe('codex');
    fixture.componentInstance.client.set('claude');
    await fixture.whenStable();
    expect(state(first).map((tab) => tab[1])).toEqual(['true', 'false']);
    const panels = [...el.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
    expect(
      panels.map((panel) =>
        document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.textContent?.trim(),
      ),
    ).toEqual(['Claude Code', 'Codex']);
  });

  it('points every tab’s aria-controls at a panel in the page, the unchosen ones hidden', async () => {
    const { first, tabs } = await render();
    const controlled = tabs(first).map((tab) =>
      document.getElementById(tab.getAttribute('aria-controls') ?? ''),
    );
    expect(controlled.map((panel) => [panel?.getAttribute('role'), panel?.hidden])).toEqual([
      ['tabpanel', false],
      ['tabpanel', true],
    ]);
  });

  it('keeps the first tab in the tab order when the value is none of the options', async () => {
    const { fixture, second, state } = await render();
    fixture.componentInstance.show.set('gone');
    await fixture.whenStable();
    expect(state(second).map((tab) => tab[2])).toEqual(['0', '-1', '-1']);
  });

  it('follows the reading direction: ArrowRight goes back in a right-to-left page', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: Directionality, useValue: { value: 'rtl', change: EMPTY } }],
    });
    const { fixture, second, tabs, press } = await render();
    const [everything, comments] = tabs(second);
    await press(everything, 'ArrowRight', 39);
    expect(fixture.componentInstance.show()).toBe('history');
    await press(document.activeElement ?? undefined, 'ArrowLeft', 37);
    expect(fixture.componentInstance.show()).toBe('everything');
    expect(comments).toBeDefined();
  });

  it('has its own ids with two on one page', async () => {
    const { first, second, tabs } = await render();
    const ids = [...tabs(first), ...tabs(second)].map((tab) => tab.id);
    expect(new Set(ids).size).toBe(5);
  });

  it('keeps one option alone and selected, and the arrows leave it there', async () => {
    const fixture = TestBed.createComponent(Segmented);
    fixture.componentRef.setInput('label', 'Assistant');
    fixture.componentRef.setInput('options', [{ value: 'claude', label: 'Claude Code' }]);
    fixture.componentRef.setInput('value', 'claude');
    await fixture.whenStable();
    const tab = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role="tab"]');
    tab?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39, bubbles: true }),
    );
    await fixture.whenStable();
    expect([tab?.getAttribute('aria-selected'), tab?.getAttribute('tabindex')]).toEqual([
      'true',
      '0',
    ]);
  });
});
