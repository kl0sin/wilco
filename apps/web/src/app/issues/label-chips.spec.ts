import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CdkConnectedOverlay } from '@angular/cdk/overlay';
import { By } from '@angular/platform-browser';
import { declared } from '../ui/atoms/testing';
import { LABEL_FILTER, LabelChips, fitLabels, labelSentence } from './label-chips';

const more = () => 28;

describe('fitLabels', () => {
  it('shows every label that fits and no "+N"', () => {
    expect(fitLabels([80, 80, 80], 252, 6, more)).toEqual({ shown: [0, 1, 2], cap: null });
  });

  it('shows as many as fit with room kept for "+N"', () => {
    expect(fitLabels([80, 80, 80, 80], 200, 6, more)).toEqual({ shown: [0, 1], cap: null });
  });

  it('asks "+N" for its width with the number it would show', () => {
    const asked: number[] = [];
    fitLabels([80, 80, 80, 80], 200, 6, (n) => (asked.push(n), 28));
    expect(asked).toContain(3);
    expect(asked).toContain(2);
  });

  it('shrinks a first label that does not fit instead of dropping it, down to the least width', () => {
    expect(fitLabels([136, 60], 100, 6, more)).toEqual({
      shown: [0],
      cap: { index: 0, width: 66 },
    });
    expect(fitLabels([136, 60], 70, 6, more)).toEqual({ shown: [], cap: null });
    expect(fitLabels([136], 60, 6, more)).toEqual({ shown: [0], cap: { index: 0, width: 60 } });
  });

  it('keeps a matching label where it is when it shows', () => {
    expect(fitLabels([80, 80, 80, 80], 200, 6, more, 1)).toEqual({ shown: [0, 1], cap: null });
  });

  it('puts a matching label hidden behind "+N" in the last visible place, the count unchanged', () => {
    expect(fitLabels([80, 80, 80, 80, 70], 200, 6, more, 4)).toEqual({ shown: [0, 4], cap: null });
    expect(fitLabels([80, 80, 80, 80, 120], 200, 6, more, 4)).toEqual({
      shown: [0, 4],
      cap: { index: 4, width: 80 },
    });
  });
});

describe('labelSentence', () => {
  it('says every label in its order', () => {
    expect(labelSentence(['driver app', 'offline'])).toBe('Labels: driver app, offline.');
  });
});

@Component({
  imports: [LabelChips],
  template: `<app-label-chips [labels]="labels()" [issueKey]="key" />`,
})
class Host {
  readonly labels = signal<readonly string[]>(['depot handover', 'Tablet', 'onboarding']);
  readonly key = 'DSP-224';
}

const picks: [string, string][] = [];
const active = signal<readonly string[]>(['tablet']);

async function render(pickable: boolean) {
  TestBed.configureTestingModule({
    providers: pickable
      ? [
          {
            provide: LABEL_FILTER,
            useValue: { active, pick: (label: string, key: string) => picks.push([label, key]) },
          },
        ]
      : [],
  });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, host: el.querySelector('app-label-chips') as HTMLElement };
}

describe('LabelChips', () => {
  afterEach(() => {
    picks.length = 0;
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  it('draws each label as the label chip with its whole text as its title, hidden from screen readers and out of the tab order', async () => {
    const { host } = await render(true);
    const chips = [...host.querySelectorAll('.label app-chip')];
    expect(chips.map((chip) => chip.getAttribute('data-tone'))).toEqual([
      'label',
      'label',
      'label',
    ]);
    expect(chips.map((chip) => chip.textContent?.trim())).toEqual([
      'depot handover',
      'Tablet',
      'onboarding',
    ]);
    expect(host.getAttribute('aria-hidden')).toBe('true');
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.every((button) => button.tabIndex === -1)).toBe(true);
    expect(buttons[0]?.getAttribute('title')).toBe('depot handover');
  });

  it('rings the label the filter names, whatever its case', async () => {
    const { host } = await render(true);
    const on = [...host.querySelectorAll('.label.on')].map((node) => node.textContent?.trim());
    expect(on).toEqual(['Tablet']);
  });

  it('sends a pressed label with its card, and lets a press start the card’s drag', async () => {
    const { host } = await render(true);
    const button = host.querySelector<HTMLButtonElement>('button.label')!;
    expect(button.hasAttribute('data-lifts')).toBe(true);
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    button.dispatchEvent(down);
    // A press never moves focus to a chip, which is hidden from screen readers.
    expect(down.defaultPrevented).toBe(true);
    button.click();
    expect(picks).toEqual([['depot handover', 'DSP-224']]);
  });

  it('draws plain chips that take no press where nothing filters by label', async () => {
    const { host } = await render(false);
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelectorAll('app-chip.label').length).toBe(3);
  });

  it('opens every label from "+N" on a click, and filters from there', async () => {
    const { host, fixture } = await render(true);
    const more = host.querySelector<HTMLButtonElement>('button.more')!;
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    await fixture.whenStable();
    const pop = document.querySelector('.wl-label-pop') as HTMLElement;
    expect(pop.getAttribute('aria-hidden')).toBe('true');
    expect(pop.querySelector('.head')?.textContent?.trim()).toBe('Labels on DSP-224');
    expect([...pop.querySelectorAll('app-chip')].map((chip) => chip.textContent?.trim())).toEqual([
      'depot handover',
      'Tablet',
      'onboarding',
    ]);
    expect(pop.querySelector('p:last-child')?.textContent?.trim()).toBe(
      'Click a label to filter the board.',
    );
    pop.querySelectorAll<HTMLButtonElement>('button')[2]!.click();
    await fixture.whenStable();
    expect(picks).toEqual([['onboarding', 'DSP-224']]);
    expect(document.querySelector('.wl-label-pop')).toBeNull();
  });

  it('keeps the popover inside the window: a long list scrolls inside it, and the panel is pushed in where neither side has room', async () => {
    const { host, fixture } = await render(true);
    host.querySelector<HTMLButtonElement>('button.more')!.click();
    await fixture.whenStable();
    const list = document.querySelector('.wl-label-pop .all') as HTMLElement;
    const overlay = fixture.debugElement
      .queryAllNodes(By.directive(CdkConnectedOverlay))[0]!
      .injector.get(CdkConnectedOverlay);
    expect([declared(list, 'max-block-size'), declared(list, 'overflow-y'), overlay.push]).toEqual([
      'var(--label-pop-list-max)',
      'auto',
      true,
    ]);
  });

  it('closes the popover on Escape', async () => {
    const { host, fixture } = await render(true);
    host.querySelector<HTMLButtonElement>('button.more')!.click();
    await fixture.whenStable();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(document.querySelector('.wl-label-pop')).toBeNull();
  });

  it('shows "+N" as words without a press where nothing filters by label', async () => {
    const { host } = await render(false);
    expect(host.querySelector('.more')?.tagName).toBe('SPAN');
  });
});
