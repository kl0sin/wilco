import { Component, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { refocusAfterRender } from './refocus';

@Component({
  template: `<h1 i18n>Issue types</h1>
    <ul>
      <li class="wl-fade-out"><button type="button" id="leaving" i18n>More for Bug</button></li>
      <li><button type="button" id="next" i18n>More for Epic</button></li>
    </ul>`,
})
class Page {}

function render() {
  const fixture = TestBed.createComponent(Page);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  fixture.detectChanges();
  const byId = (id: string) => el.querySelector<HTMLElement>(`#${id}`);
  return { el, byId };
}

describe('refocusAfterRender', () => {
  afterEach(() => document.body.replaceChildren());

  it('takes focus out of a row that is leaving (its fade still runs), to the target', () => {
    const { byId } = render();
    byId('leaving')?.focus();
    refocusAfterRender(TestBed.inject(Injector), document.body, () => byId('next'));
    TestBed.tick();
    expect(document.activeElement).toBe(byId('next'));
  });

  it('leaves focus the person put somewhere that stays', () => {
    const { byId } = render();
    byId('next')?.focus();
    refocusAfterRender(TestBed.inject(Injector), document.body, () => byId('leaving'));
    TestBed.tick();
    expect(document.activeElement).toBe(byId('next'));
  });

  it('goes to the h1 when focus fell to the body and there is no target', () => {
    const { el } = render();
    refocusAfterRender(TestBed.inject(Injector), el);
    TestBed.tick();
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });
});

// Issue preview plan, task 1b.4: a holder's own heading lookup comes before the page's h1.
describe('refocusAfterRender, with a holder’s heading', () => {
  afterEach(() => document.body.replaceChildren());

  it('goes to what the lookup finds, never the h1 of the page the holder stands over', () => {
    const { el } = render();
    const frame = document.createElement('section');
    frame.innerHTML = '<h2 class="title">Retry queue stalls after 200 photos</h2>';
    el.append(frame);
    refocusAfterRender(TestBed.inject(Injector), frame, undefined, () => frame.querySelector('h2'));
    TestBed.tick();
    expect(document.activeElement).toBe(frame.querySelector('h2'));
  });
});
