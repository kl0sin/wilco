import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Retry, focusHeading } from './retry';

/** A page with a failed state: its Try again leaves when `failed` turns false. */
@Component({
  template: `
    <h1 i18n>Fleet</h1>
    @if (failed()) {
      <button type="button" id="again" (click)="again()" i18n>Try again</button>
    }
    <a href="/" id="elsewhere" i18n>Elsewhere</a>
  `,
})
class Host {
  readonly failed = signal(true);
  readonly retry = new Retry();
  asked = 0;
  /** What the next load answers: true when it worked. */
  answer: Promise<boolean> = Promise.resolve(true);
  again(): Promise<void> {
    return this.retry.again(async () => {
      this.asked++;
      this.failed.set(!(await this.answer));
    });
  }
}

function gate(): { promise: Promise<boolean>; open: (worked: boolean) => void } {
  let open: (worked: boolean) => void = () => undefined;
  const promise = new Promise<boolean>((resolve) => (open = resolve));
  return { promise, open };
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = () => el.querySelector<HTMLButtonElement>('#again');
  const h1 = el.querySelector('h1') as HTMLElement;
  return { fixture, host: fixture.componentInstance, el, button, h1 };
}

describe('Retry', () => {
  it('asks once while a try runs, and is busy until it ended', async () => {
    const { fixture, host } = await render();
    const late = gate();
    host.answer = late.promise;
    const first = host.again();
    void host.again();
    expect([host.asked, host.retry.busy()]).toEqual([1, true]);
    late.open(false);
    await first;
    await fixture.whenStable();
    expect([host.asked, host.retry.busy()]).toEqual([1, false]);
    await host.again();
    expect(host.asked).toBe(2);
  });

  it('puts focus on the page’s h1 once the try worked and Try again left with the failed state', async () => {
    const { fixture, host, button, h1 } = await render();
    button()?.focus();
    await host.again();
    await fixture.whenStable();
    expect([button(), document.activeElement, h1.tabIndex]).toEqual([null, h1, -1]);
  });

  it('leaves focus on Try again when the try failed again', async () => {
    const { fixture, host, button } = await render();
    host.answer = Promise.resolve(false);
    const again = button() as HTMLButtonElement;
    again.focus();
    await host.again();
    await fixture.whenStable();
    expect([button(), document.activeElement]).toEqual([again, again]);
  });

  it('leaves focus where the person put it meanwhile', async () => {
    const { fixture, host, el, button } = await render();
    const late = gate();
    host.answer = late.promise;
    button()?.focus();
    const done = host.again();
    const elsewhere = el.querySelector('#elsewhere') as HTMLElement;
    elsewhere.focus();
    late.open(true);
    await done;
    await fixture.whenStable();
    expect(document.activeElement).toBe(elsewhere);
  });

  it('does nothing with a try it was told to forget, and is free at once', async () => {
    const { fixture, host, button, h1 } = await render();
    const late = gate();
    host.answer = late.promise;
    button()?.focus();
    const done = host.again();
    host.retry.forget();
    expect(host.retry.busy()).toBe(false);
    late.open(true);
    await done;
    await fixture.whenStable();
    expect([host.retry.busy(), document.activeElement === h1]).toEqual([false, false]);
  });

  it('does nothing once the page is gone', async () => {
    const { fixture, host, button, h1 } = await render();
    const late = gate();
    host.answer = late.promise;
    button()?.focus();
    const done = host.again();
    fixture.destroy();
    late.open(true);
    await done;
    expect(document.activeElement === h1).toBe(false);
  });
});

describe('focusHeading', () => {
  it('focuses the first h1, made focusable by script only, or the root when there is none', () => {
    const root = document.createElement('main');
    root.innerHTML = '<p>Text</p><h1>Fleet</h1><h1>Other</h1>';
    document.body.append(root);
    focusHeading(root);
    const h1 = root.querySelector('h1');
    expect([document.activeElement, h1?.getAttribute('tabindex')]).toEqual([h1, '-1']);
    root.innerHTML = '<p>Text</p>';
    focusHeading(root);
    expect([document.activeElement, root.getAttribute('tabindex')]).toEqual([root, '-1']);
    root.remove();
  });

  it('focuses the h1 of the page around a section that has none of its own', () => {
    const page = document.createElement('app-page');
    page.innerHTML = '<h1>Organisation settings</h1><section><h2>General</h2></section>';
    document.body.append(page);
    focusHeading(page.querySelector('section') as HTMLElement);
    expect(document.activeElement).toBe(page.querySelector('h1'));
    page.remove();
  });
});

// Issue preview plan, task 1b.4: a holder inside another page focuses its own heading.
describe('focusHeading, with a holder’s lookup', () => {
  it('focuses what the lookup finds, else the root, never the h1 of the page around it', () => {
    const page = document.createElement('app-page');
    page.innerHTML =
      '<h1>Issues</h1><section class="frame"><h2 class="title">Retry queue stalls</h2></section>';
    document.body.append(page);
    const frame = page.querySelector<HTMLElement>('.frame')!;
    focusHeading(frame, () => frame.querySelector('h2'));
    expect(document.activeElement).toBe(frame.querySelector('h2'));
    focusHeading(frame, () => null);
    expect(document.activeElement).toBe(frame);
    page.remove();
  });
});
