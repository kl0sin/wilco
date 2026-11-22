import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS } from './announce';
import { BUSY_DELAY_MS, ButtonDirective, type ButtonSize, type ButtonVariant } from './button';

/** What the app's polite live region says now: null before anything was said. */
const announced = () => document.getElementById('wl-announcer')?.textContent ?? null;

@Component({
  imports: [ButtonDirective],
  template: `
    <form (submit)="submitted = submitted + 1; $event.preventDefault()">
      <input name="title" />
      <button
        type="submit"
        [appButton]="variant()"
        [size]="size()"
        [busy]="busy()"
        busyLabel="Creating project…"
        i18n-busyLabel
        (click)="clicked = clicked + 1"
        i18n
      >
        Create project
      </button>
    </form>
    <button
      appButton
      id="bare"
      type="button"
      [unavailable]="unavailable()"
      (click)="clicked = clicked + 1"
      i18n
    >
      Cancel
    </button>
    <button appButton="ghost" block id="block" type="button" i18n>Wide</button>
    <a
      appButton="accent"
      id="link"
      href="/projects/new"
      [busy]="busy()"
      (click)="clicked = clicked + 1"
      i18n
      >New project</a
    >
  `,
})
class Host {
  readonly variant = signal<ButtonVariant>('accent');
  readonly size = signal<ButtonSize>('lg');
  readonly busy = signal(false);
  readonly unavailable = signal(false);
  clicked = 0;
  submitted = 0;
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const submit = el.querySelector('button[type="submit"]') as HTMLButtonElement;
  const settle = () => fixture.whenStable();
  // Under fake timers whenStable() would wait on a timer that never runs: render synchronously instead.
  const render = () => fixture.detectChanges();
  return { fixture, host: fixture.componentInstance, el, submit, settle, render };
}

const classes = (node: Element | null) => [...(node?.classList ?? [])].sort();

describe('ButtonDirective', () => {
  afterEach(() => vi.useRealTimers());

  it('is the line button at 36 px when nothing is chosen, and keeps the native element', async () => {
    const { el } = await render();
    const bare = el.querySelector('#bare');
    expect([bare?.tagName, bare?.getAttribute('type'), classes(bare)]).toEqual([
      'BUTTON',
      'button',
      ['wl-btn', 'wl-btn--line'],
    ]);
  });

  it.each([
    ['accent', 'lg', ['wl-btn', 'wl-btn--accent']],
    ['ink', 'md', ['wl-btn', 'wl-btn--ink', 'wl-btn--md']],
    ['line', 'xl', ['wl-btn', 'wl-btn--line', 'wl-btn--xl']],
    ['ghost', 'md', ['wl-btn', 'wl-btn--ghost', 'wl-btn--md']],
  ] as const)('renders %s at size %s with one class each', async (variant, size, expected) => {
    const { host, submit, settle } = await render();
    host.variant.set(variant);
    host.size.set(size);
    await settle();
    expect(classes(submit)).toEqual(expected);
  });

  it('fills the line with block, also as a bare attribute', async () => {
    const { el } = await render();
    expect(classes(el.querySelector('#block'))).toEqual([
      'wl-btn',
      'wl-btn--block',
      'wl-btn--ghost',
    ]);
  });

  it('works on a link, which keeps its address', async () => {
    const { el } = await render();
    const link = el.querySelector('#link');
    expect([link?.getAttribute('href'), classes(link)]).toEqual([
      '/projects/new',
      ['wl-btn', 'wl-btn--accent'],
    ]);
  });

  it('lets clicks and submits through while it is not busy', async () => {
    const { host, submit } = await render();
    submit.click();
    expect([host.clicked, host.submitted]).toEqual([1, 1]);
  });

  it('says it is busy without disabling the button, so focus stays on it', async () => {
    const { host, submit, settle } = await render();
    expect([submit.getAttribute('aria-busy'), submit.getAttribute('aria-disabled')]).toEqual([
      null,
      null,
    ]);
    submit.focus();
    host.busy.set(true);
    await settle();
    expect([
      submit.getAttribute('aria-busy'),
      submit.getAttribute('aria-disabled'),
      submit.disabled,
      document.activeElement === submit,
    ]).toEqual(['true', 'true', false, true]);
  });

  it('keeps an unavailable button focusable, says aria-disabled without busy, and swallows its clicks', async () => {
    const { host, el, settle } = await render();
    const cancel = el.querySelector<HTMLButtonElement>('#bare');
    cancel?.focus();
    host.unavailable.set(true);
    await settle();
    expect([
      cancel?.getAttribute('aria-disabled'),
      cancel?.getAttribute('aria-busy'),
      cancel?.disabled,
      document.activeElement === cancel,
    ]).toEqual(['true', null, false, true]);
    cancel?.click();
    expect(host.clicked).toBe(0);
    host.unavailable.set(false);
    await settle();
    cancel?.click();
    expect([host.clicked, cancel?.getAttribute('aria-disabled')]).toEqual([1, null]);
  });

  it('is described by the words its page names, and by nothing otherwise', async () => {
    @Component({
      imports: [ButtonDirective],
      template: `
        <button type="button" appButton [describedBy]="why()" i18n>Archive project</button>
        <p id="archive-why" i18n>Save or discard your changes first.</p>
      `,
    })
    class Described {
      readonly why = signal<string | null>('archive-why');
    }
    const fixture = TestBed.createComponent(Described);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button');
    expect(button?.getAttribute('aria-describedby')).toBe('archive-why');
    fixture.componentInstance.why.set(null);
    await fixture.whenStable();
    expect(button?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('swallows a click while busy: no submit, and the consumer’s own click handler does not run', async () => {
    const { host, submit, settle } = await render();
    host.busy.set(true);
    await settle();
    submit.click();
    expect([host.clicked, host.submitted]).toEqual([0, 0]);
  });

  it('swallows the click that Enter in another field sends to the default button while busy', async () => {
    const { el, host, submit, settle } = await render();
    host.busy.set(true);
    await settle();
    // A browser submits on Enter in a text field by clicking the form's default button; jsdom does not, so the click stands in for it here, and e2e/styleguide presses the real Enter.
    const title = el.querySelector('input') as HTMLInputElement;
    title.focus();
    submit.click();
    expect([host.clicked, host.submitted, document.activeElement === title]).toEqual([0, 0, true]);
  });

  it('does not follow a link while busy', async () => {
    const { el, host, settle } = await render();
    host.busy.set(true);
    await settle();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    el.querySelector('#link')?.dispatchEvent(event);
    expect([event.defaultPrevented, host.clicked]).toEqual([true, 0]);
  });

  it('lets clicks through again once it is no longer busy', async () => {
    const { host, submit, settle } = await render();
    host.busy.set(true);
    await settle();
    host.busy.set(false);
    await settle();
    submit.click();
    expect([host.clicked, host.submitted, submit.hasAttribute('aria-busy')]).toEqual([1, 1, false]);
  });

  it('announces its busy label politely, only once the wait has lasted', async () => {
    const { host, render: draw } = await render();
    vi.useFakeTimers();
    host.busy.set(true);
    draw();
    await vi.advanceTimersByTimeAsync(BUSY_DELAY_MS - 1);
    expect(announced()).toBeNull();
    await vi.advanceTimersByTimeAsync(1 + ANNOUNCE_DELAY_MS);
    expect(announced()).toBe('Creating project…');
  });

  it('announces nothing when the wait ends first', async () => {
    const { host, render: draw } = await render();
    vi.useFakeTimers();
    host.busy.set(true);
    draw();
    await vi.advanceTimersByTimeAsync(BUSY_DELAY_MS - 1);
    host.busy.set(false);
    draw();
    await vi.advanceTimersByTimeAsync(BUSY_DELAY_MS + ANNOUNCE_DELAY_MS);
    expect(announced()).toBeNull();
  });

  it('announces nothing when the wait ends before the sentence is due', async () => {
    const { host, render: draw } = await render();
    vi.useFakeTimers();
    host.busy.set(true);
    draw();
    vi.advanceTimersByTime(BUSY_DELAY_MS);
    host.busy.set(false);
    draw();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(announced()).toBe('');
  });

  it('announces nothing when the button is gone before the sentence is due (the page moved on)', async () => {
    const { fixture, host, render: draw } = await render();
    vi.useFakeTimers();
    host.busy.set(true);
    draw();
    vi.advanceTimersByTime(BUSY_DELAY_MS);
    fixture.destroy();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(announced()).toBe('');
  });

  it('announces nothing when it has no busy label', async () => {
    const { el, host, render: draw } = await render();
    vi.useFakeTimers();
    host.busy.set(true);
    draw();
    await vi.advanceTimersByTimeAsync(BUSY_DELAY_MS + ANNOUNCE_DELAY_MS);
    // The link is busy too, without a label: one announcement, the submit button's.
    expect([announced(), el.querySelector('#link')?.getAttribute('aria-busy')]).toEqual([
      'Creating project…',
      'true',
    ]);
  });
  it('paints the danger tone from its tokens and keeps the verb as the name', async () => {
    const { el, host, submit, render: draw } = await render();
    host.variant.set('danger');
    host.size.set('sm');
    draw();
    expect(classes(submit)).toEqual(['wl-btn', 'wl-btn--danger', 'wl-btn--sm']);
    expect(submit.textContent?.trim()).toBe('Create project');
    // Busy, the danger button still swallows the click and keeps its name.
    host.busy.set(true);
    draw();
    submit.click();
    expect([host.clicked, submit.textContent?.trim()]).toEqual([0, 'Create project']);
    expect(el.querySelector('#bare')?.classList.contains('wl-btn--danger')).toBe(false);
  });
});
