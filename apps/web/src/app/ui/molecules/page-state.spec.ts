import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { declared } from '../atoms/testing';
import { PageState, type PageStateKind } from './page-state';

@Component({
  imports: [PageState],
  template: `
    <app-page-state
      [kind]="kind()"
      [heading]="heading()"
      [message]="message()"
      [busy]="busy()"
      [look]="look()"
      (retry)="retried = retried + 1"
    >
      <div class="wl-skeleton" id="rows"></div>
      <a action href="/" i18n>All projects</a>
    </app-page-state>
  `,
})
class Host {
  readonly kind = signal<PageStateKind>('loading');
  readonly heading = signal<string | undefined>('FLT');
  readonly message = signal('Loading issues…');
  readonly busy = signal(false);
  readonly look = signal<'plain' | 'framed'>('plain');
  retried = 0;
}

async function render(kind: PageStateKind, message: string, heading?: string) {
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  host.kind.set(kind);
  host.message.set(message);
  host.heading.set(heading);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const h1s = () => [...el.querySelectorAll('h1')];
  const text = (selector: string) => el.querySelector(selector)?.textContent?.trim() ?? null;
  return { fixture, host, el, h1s, text };
}

describe('PageState', () => {
  it('while loading: a heading for screen readers, the sentence in a status, the placeholder hidden from them', async () => {
    const { el, h1s, text } = await render('loading', 'Loading issues…', 'FLT');
    expect(
      h1s().map((h1) => [h1.textContent?.trim(), h1.classList.contains('tw:sr-only')]),
    ).toEqual([['FLT', true]]);
    expect([text('[role="status"]'), text('[role="alert"]')]).toEqual(['Loading issues…', null]);
    expect(el.querySelector('#rows')?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(el.querySelector('a')).toBeNull();
  });

  it('adds no heading when the page shows its own header', async () => {
    const { h1s, text } = await render('loading', 'Loading projects…');
    expect([h1s().length, text('[role="status"]')]).toEqual([0, 'Loading projects…']);
  });

  it('when loading failed: the sentence as an alert and a Try again that asks', async () => {
    const { fixture, host, el, h1s, text } = await render(
      'failed',
      'The issues could not be loaded.',
      'FLT',
    );
    expect(
      h1s().map((h1) => [h1.textContent?.trim(), h1.classList.contains('tw:sr-only')]),
    ).toEqual([['FLT', true]]);
    expect([text('[role="alert"]'), text('[role="status"]'), el.querySelector('#rows')]).toEqual([
      'The issues could not be loaded.',
      null,
      null,
    ]);
    const retry = el.querySelector('button');
    expect([retry?.textContent?.trim(), retry?.getAttribute('type')]).toEqual([
      'Try again',
      'button',
    ]);
    retry?.click();
    await fixture.whenStable();
    expect(host.retried).toBe(1);
  });

  it('while the page tries again: Try again keeps focus, says it is busy and asks nothing more', async () => {
    const { fixture, host, el } = await render('failed', 'The issues could not be loaded.', 'FLT');
    host.busy.set(true);
    await fixture.whenStable();
    const retry = el.querySelector('button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    await fixture.whenStable();
    expect([retry.getAttribute('aria-busy'), host.retried, document.activeElement]).toEqual([
      'true',
      0,
      retry,
    ]);
  });

  it('says a second failure again: the alert is a new element once the try ended', async () => {
    const { fixture, host, el } = await render('failed', 'The issues could not be loaded.', 'FLT');
    const first = el.querySelector('[role="alert"]');
    host.busy.set(true);
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')).toBe(first);
    host.busy.set(false);
    await fixture.whenStable();
    const second = el.querySelector('[role="alert"]');
    expect([second?.textContent?.trim(), second === first, second?.isConnected]).toEqual([
      'The issues could not be loaded.',
      false,
      true,
    ]);
  });

  it('when the thing is missing: the heading in sight, what happened, and the page’s way back', async () => {
    const { el, h1s, text } = await render(
      'missing',
      'There is no project with this key, or you cannot see it.',
      'Project not found',
    );
    expect(
      h1s().map((h1) => [h1.textContent?.trim(), h1.classList.contains('tw:sr-only')]),
    ).toEqual([['Project not found', false]]);
    expect([
      text('p'),
      text('a'),
      el.querySelector('[role="status"], [role="alert"], button, #rows'),
    ]).toEqual(['There is no project with this key, or you cannot see it.', 'All projects', null]);
  });

  it('in the framed look: failed and missing in the ring frame with the quiet mark, the loading sentence for screen readers only', async () => {
    const seen: unknown[] = [];
    for (const kind of ['loading', 'failed', 'missing'] as const) {
      TestBed.resetTestingModule();
      const fixture = TestBed.createComponent(Host);
      fixture.componentInstance.kind.set(kind);
      fixture.componentInstance.look.set('framed');
      fixture.componentInstance.message.set('Said.');
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      seen.push([
        kind,
        el.querySelector('.frame app-mark.quiet')
          ? 'quiet mark'
          : el.querySelector('app-mark')
            ? 'accent mark'
            : 'none',
        el.querySelector('[role="status"]')?.classList.contains('tw:sr-only') ?? null,
      ]);
    }
    expect(seen).toEqual([
      ['loading', 'none', true],
      ['failed', 'quiet mark', null],
      ['missing', 'quiet mark', null],
    ]);
  });

  it('shows the placeholder, its cards included, only once the wait has lasted, as the sentence', async () => {
    const shown: string[] = [];
    for (const look of ['plain', 'framed'] as const) {
      TestBed.resetTestingModule();
      const fixture = TestBed.createComponent(Host);
      fixture.componentInstance.look.set(look);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const placeholder = el.querySelector<HTMLElement>('#rows')!.parentElement!;
      shown.push(declared(placeholder, 'animation'));
    }
    expect(shown).toEqual([
      'wl-fade-in var(--dur-base) var(--curve-out) var(--delay-busy) both',
      'wl-fade-in var(--dur-base) var(--curve-out) var(--delay-busy) both',
    ]);
  });
});
