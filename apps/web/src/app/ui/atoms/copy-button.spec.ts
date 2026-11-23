import { Clipboard } from '@angular/cdk/clipboard';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from './announce';
import { CopyButton } from './copy-button';

const SECRET = `wilco_${'3f'.repeat(32)}`;
const announced = () => document.getElementById('wl-announcer')?.textContent ?? null;

@Component({
  imports: [CopyButton],
  template: `<app-copy-button
    [text]="text"
    [label]="label"
    (failed)="failures = failures + 1"
    (copied)="copies = copies + 1"
  />`,
})
class Host {
  protected readonly text = SECRET;
  protected readonly label = 'Copy token';
  failures = 0;
  copies = 0;
}

@Component({
  imports: [CopyButton],
  template: `<app-copy-button
    kind="link"
    size="sm"
    [text]="url"
    label="Copy link to the sign-in page"
    i18n-label
  />`,
})
class LinkHost {
  protected readonly url = 'https://wilco.example.com/sign-in';
}

async function render(works: boolean | boolean[]) {
  const answers = Array.isArray(works) ? [...works] : null;
  const copy = vi.fn(() => (answers ? (answers.shift() ?? false) : (works as boolean)));
  TestBed.configureTestingModule({ providers: [{ provide: Clipboard, useValue: { copy } }] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = el.querySelector('button') as HTMLButtonElement;
  const press = async () => {
    button.click();
    await fixture.whenStable();
  };
  // Under fake timers whenStable() would wait on a timer that never runs: render synchronously instead.
  const pressNow = () => {
    button.click();
    fixture.detectChanges();
  };
  const copied = () => [...el.querySelectorAll('.copied')].map((node) => node.textContent?.trim());
  return { fixture, el, button, copy, press, pressNow, copied };
}

describe('CopyButton', () => {
  afterEach(() => vi.useRealTimers());

  it('is a button named by its label that shows the word Copy', async () => {
    const { button } = await render(true);
    expect([button.type, button.getAttribute('aria-label'), button.textContent?.trim()]).toEqual([
      'button',
      'Copy token',
      'Copy',
    ]);
  });

  it('shows "Copy link" with the link icon when it copies an address', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: Clipboard, useValue: { copy: () => true } }],
    });
    const fixture = TestBed.createComponent(LinkHost);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button');
    expect([button?.getAttribute('aria-label'), button?.textContent?.trim()]).toEqual([
      'Copy link to the sign-in page',
      'Copy link',
    ]);
    expect(button?.querySelector('app-icon')).not.toBeNull();
  });

  it('shows what it copies as its words, quiet and 32 px, when it names that itself (the issue page’s copy line)', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: Clipboard, useValue: { copy: () => true } }],
    });
    const fixture = TestBed.createComponent(CopyButton);
    fixture.componentRef.setInput('text', 'Start FLT-501 in wilco');
    fixture.componentRef.setInput('label', 'Copy line for assistant');
    fixture.componentRef.setInput('kind', 'named');
    fixture.componentRef.setInput('size', 'md');
    fixture.componentRef.setInput('quiet', true);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button');
    expect([
      button?.textContent?.trim(),
      button?.hasAttribute('aria-label'),
      button?.classList.contains('wl-btn--ghost'),
      button?.classList.contains('wl-btn--md'),
      button?.querySelector('app-icon') !== null,
    ]).toEqual(['Copy line for assistant', false, true, true, true]);
  });

  it('copies the text and says "Copied" beside the button, then politely to screen readers', async () => {
    const { fixture, copy, pressNow, copied } = await render(true);
    vi.useFakeTimers();
    pressNow();
    expect(copy).toHaveBeenCalledWith(SECRET);
    expect(copied()).toEqual(['Copied']);
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(announced()).toBe('Copied');
    expect(fixture.componentInstance.copies).toBe(1);
    expect(document.getElementById('wl-announcer')?.getAttribute('aria-live')).toBe('polite');
  });

  it('never puts the copied text in the page, an attribute or an announcement', async () => {
    const { el, press } = await render(true);
    await press();
    const attributes = [...el.querySelectorAll('*')].flatMap((node) =>
      [...node.attributes].map((attribute) => attribute.value),
    );
    expect(el.textContent).not.toContain('wilco_');
    expect(attributes.some((value) => value.includes('wilco_'))).toBe(false);
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it('fires failed and says nothing when the copy does not work', async () => {
    const { fixture, pressNow, copied } = await render(false);
    vi.useFakeTimers();
    pressNow();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect([fixture.componentInstance.failures, copied(), announced() ?? '']).toEqual([1, [], '']);
    expect(fixture.componentInstance.copies).toBe(0);
  });

  it('shows Copied again on a second copy, and takes it away when a later copy fails', async () => {
    const { press, copied, el } = await render([true, true, false]);
    await press();
    const first = el.querySelector('.copied');
    await press();
    // A new element, so the confirmation enters again and is said again.
    expect(copied()).toEqual(['Copied']);
    expect(el.querySelector('.copied')).not.toBe(first);
    await press();
    expect(copied()).toEqual([]);
  });
});
