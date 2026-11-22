import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Disclosure } from './disclosure';

@Component({
  imports: [Disclosure],
  template: `
    <app-disclosure [heading]="text.ended" [(open)]="ended"
      ><p>{{ text.body }}</p></app-disclosure
    >
    <app-disclosure [heading]="text.files"
      ><p>{{ text.other }}</p></app-disclosure
    >
  `,
})
class Host {
  readonly ended = signal(false);
  protected readonly text = {
    ended: 'Ended tokens',
    files: 'Keep it out of files',
    body: 'Revoked 20 Nov',
    other: 'Put the token in your shell profile.',
  };
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [first, second] = [...el.querySelectorAll<HTMLButtonElement>('button')];
  const region = (button: HTMLButtonElement | undefined) =>
    el.querySelector<HTMLElement>(`[id="${button?.getAttribute('aria-controls')}"]`);
  const key = (button: HTMLButtonElement | undefined, key: string) =>
    button?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  return { fixture, el, first, second, region, key };
}

@Component({
  imports: [Disclosure],
  template: `
    <app-disclosure [heading]="text.heading" [level]="2" [(open)]="open"
      ><span summary class="summary">{{ text.summary }}</span>
      <p>{{ text.body }}</p></app-disclosure
    >
  `,
})
class Summarised {
  readonly open = signal(false);
  protected readonly text = { heading: 'Details', summary: 'Reopened, Piotr', body: 'Rows' };
}

@Component({
  imports: [Disclosure],
  template: `
    <app-disclosure [heading]="text.heading" described [(open)]="open"
      ><span toggleText i18n>Can reach <i class="glyph"></i>{{ text.name }} from</span
      ><span summary>{{ text.summary }}</span>
      <p>{{ text.body }}</p></app-disclosure
    >
  `,
})
class Drawn {
  readonly open = signal(false);
  protected readonly text = {
    heading: 'Can reach In QA from',
    name: 'In QA',
    summary: 'From In progress, Code review',
    body: 'Sources',
  };
}

describe('Disclosure', () => {
  it('draws projected toggle text in place of its heading, and is described by its summary while closed', async () => {
    const fixture = TestBed.createComponent(Drawn);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const toggle = el.querySelector('button');
    expect(toggle?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Can reach In QA from');
    expect(toggle?.querySelector('.glyph')).not.toBeNull();
    const described = () =>
      el.querySelector(`[id="${toggle?.getAttribute('aria-describedby')}"]`)?.textContent?.trim();
    expect(described()).toBe('From In progress, Code review');
    toggle?.click();
    await fixture.whenStable();
    expect(toggle?.getAttribute('aria-describedby')).toBeNull();
  });

  it('shows its summary only while closed, and is a heading when given a level', async () => {
    const fixture = TestBed.createComponent(Summarised);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const heading = el.querySelector('[role="heading"]');
    const seen = [
      heading?.getAttribute('aria-level'),
      heading?.querySelector('button')?.textContent?.trim(),
      el.querySelector('.summary')?.textContent,
    ];
    fixture.componentInstance.open.set(true);
    await fixture.whenStable();
    expect([...seen, el.querySelector('.summary')]).toEqual([
      '2',
      'Details',
      'Reopened, Piotr',
      null,
    ]);
  });

  it('is a button named by its heading that says in aria-expanded whether it is open', async () => {
    const { fixture, first } = await render();
    expect([first?.type, first?.textContent?.trim(), first?.getAttribute('aria-expanded')]).toEqual(
      ['button', 'Ended tokens', 'false'],
    );
    first?.click();
    await fixture.whenStable();
    expect(first?.getAttribute('aria-expanded')).toBe('true');
    first?.click();
    await fixture.whenStable();
    expect(first?.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens and closes with Enter and Space, as the native button it is', async () => {
    // A native button turns Enter and Space into a click: the part listens to the click only, so a key opens it exactly once.
    const { fixture, first, key } = await render();
    key(first, 'Enter');
    first?.click();
    await fixture.whenStable();
    expect(first?.getAttribute('aria-expanded')).toBe('true');
    key(first, ' ');
    first?.click();
    await fixture.whenStable();
    expect(first?.getAttribute('aria-expanded')).toBe('false');
  });

  it('points aria-controls at the region it shows, and keeps the region out of sight while closed', async () => {
    const { fixture, first, region } = await render();
    expect(region(first)).not.toBeNull();
    expect([region(first)?.hidden, region(first)?.textContent?.trim()]).toEqual([
      true,
      'Revoked 20 Nov',
    ]);
    first?.click();
    await fixture.whenStable();
    expect(region(first)?.hidden).toBe(false);
  });

  it('binds open both ways', async () => {
    const { fixture, first, region } = await render();
    fixture.componentInstance.ended.set(true);
    await fixture.whenStable();
    expect([first?.getAttribute('aria-expanded'), region(first)?.hidden]).toEqual(['true', false]);
    first?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.ended()).toBe(false);
  });

  it('has its own ids with two on one page, each opening alone', async () => {
    const { fixture, first, second, region } = await render();
    expect(first?.getAttribute('aria-controls')).not.toBe(second?.getAttribute('aria-controls'));
    second?.click();
    await fixture.whenStable();
    expect([region(first)?.hidden, region(second)?.hidden]).toEqual([true, false]);
  });
});
