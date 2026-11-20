import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BUSY_DELAY_MS, ButtonDirective, type ButtonSize, type ButtonVariant } from './button';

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
    <button appButton id="bare" type="button" i18n>Cancel</button>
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
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();
    host.busy.set(true);
    draw();
    await vi.advanceTimersByTimeAsync(BUSY_DELAY_MS - 1);
    expect(announce).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await vi.dynamicImportSettled();
    expect(announce.mock.calls).toEqual([['Creating project…', 'polite']]);
  });

  it('announces nothing when the wait ends first', async () => {
    const { host, render: draw } = await render();
    vi.useFakeTimers();
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();
    host.busy.set(true);
    draw();
    await vi.advanceTimersByTimeAsync(BUSY_DELAY_MS - 1);
    host.busy.set(false);
    draw();
    await vi.advanceTimersByTimeAsync(BUSY_DELAY_MS);
    await vi.dynamicImportSettled();
    expect(announce).not.toHaveBeenCalled();
  });

  it('announces nothing when the wait ends while the announcer loads', async () => {
    const { host, render: draw } = await render();
    vi.useFakeTimers();
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();
    host.busy.set(true);
    draw();
    vi.advanceTimersByTime(BUSY_DELAY_MS);
    host.busy.set(false);
    draw();
    await vi.dynamicImportSettled();
    expect(announce).not.toHaveBeenCalled();
  });

  it('announces nothing when the button is gone while the announcer loads (the page moved on)', async () => {
    const { fixture, host, render: draw } = await render();
    vi.useFakeTimers();
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();
    host.busy.set(true);
    draw();
    vi.advanceTimersByTime(BUSY_DELAY_MS);
    fixture.destroy();
    await vi.dynamicImportSettled();
    expect(announce).not.toHaveBeenCalled();
  });

  it('announces nothing when it has no busy label', async () => {
    const { el, host, render: draw } = await render();
    vi.useFakeTimers();
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();
    host.busy.set(true);
    draw();
    await vi.advanceTimersByTimeAsync(BUSY_DELAY_MS);
    await vi.dynamicImportSettled();
    // The link is busy too, without a label: one announcement, the submit button's.
    expect([
      announce.mock.calls.length,
      el.querySelector('#link')?.getAttribute('aria-busy'),
    ]).toEqual([1, 'true']);
  });
});
