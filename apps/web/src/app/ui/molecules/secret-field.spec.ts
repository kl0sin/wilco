import { Clipboard } from '@angular/cdk/clipboard';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from '../atoms/announce';
import { SecretField } from './secret-field';

const SECRET = `wilco_${'3f'.repeat(32)}`;
const WARNING = 'Copy your token now. It will not be shown again.';

@Component({
  imports: [SecretField],
  template: `<app-secret-field
    [value]="secret"
    [label]="label"
    [description]="warning()"
    [copyLabel]="copyLabel"
    [failedMessage]="failedMessage"
  />`,
})
class Host {
  protected readonly secret = SECRET;
  protected readonly label = 'Token';
  readonly warning = signal<string | undefined>(WARNING);
  protected readonly copyLabel = 'Copy token';
  protected readonly failedMessage =
    'Copy did not work. The token is selected: press Ctrl+C or ⌘C.';
}

async function render(works: boolean | boolean[]) {
  const answers = Array.isArray(works) ? [...works] : null;
  const copy = vi.fn(() => (answers ? (answers.shift() ?? false) : (works as boolean)));
  TestBed.configureTestingModule({ providers: [{ provide: Clipboard, useValue: { copy } }] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = el.querySelector('textarea') as HTMLTextAreaElement;
  const describedBy = () =>
    (field.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent?.trim());
  return { fixture, el, field, describedBy };
}

describe('SecretField', () => {
  afterEach(() => vi.useRealTimers());

  it('shows the value in a read-only mono field named Token and described by the warning', async () => {
    const { field, describedBy } = await render(true);
    expect([
      field.value,
      field.readOnly,
      field.labels?.[0]?.textContent?.trim(),
      field.classList.contains('wl-input--mono'),
    ]).toEqual([SECRET, true, 'Token', true]);
    expect(describedBy()).toEqual([WARNING]);
  });

  it('selects the value and says how to copy by hand when copying fails', async () => {
    const { fixture, el, field } = await render(false);
    vi.useFakeTimers();
    el.querySelector('button')?.click();
    fixture.detectChanges();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    const line = 'Copy did not work. The token is selected: press Ctrl+C or ⌘C.';
    expect(el.textContent).toContain(line);
    expect([document.activeElement, field.selectionStart, field.selectionEnd]).toEqual([
      field,
      0,
      SECRET.length,
    ]);
    expect(document.getElementById('wl-announcer')?.textContent).toBe(line);
  });

  it('never puts the value in an aria-label, a live region or the announcer', async () => {
    const { fixture, el } = await render(true);
    vi.useFakeTimers();
    el.querySelector('button')?.click();
    fixture.detectChanges();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    const labelled = [...el.querySelectorAll('[aria-label]')].map((node) =>
      node.getAttribute('aria-label'),
    );
    const live = [...document.querySelectorAll('[aria-live], [role="status"], [role="alert"]')].map(
      (node) => node.textContent,
    );
    expect(labelled.join(' ')).not.toContain('wilco_');
    expect(live.join(' ')).not.toContain('wilco_');
    expect(labelled).toContain('Copy token');
  });

  it('is described by nothing when it is given no description', async () => {
    const { fixture, field } = await render(true);
    fixture.componentInstance.warning.set(undefined);
    await fixture.whenStable();
    expect(field.hasAttribute('aria-describedby')).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Copy your token now');
  });

  it('takes the failure line away when a later copy works', async () => {
    const { fixture, el } = await render([false, true]);
    el.querySelector('button')?.click();
    await fixture.whenStable();
    el.querySelector('button')?.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Copied');
    expect(el.textContent).not.toContain('Copy did not work');
  });
});
