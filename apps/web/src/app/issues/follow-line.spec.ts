import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Follow } from '@wilco/contracts';
import { FollowLine } from './follow-line';

@Component({
  imports: [FollowLine],
  template: `<app-follow-line
    [follow]="follow()"
    [held]="held()"
    (turn)="toggled = toggled + 1"
  />`,
})
class Host {
  readonly follow = signal<Follow>({ following: true, why: 'assigned', hand: null, waiting: null });
  readonly held = signal(false);
  toggled = 0;
}

describe('FollowLine (For you plan, task 3.2)', () => {
  const render = async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const text = () =>
      [...el.querySelector('app-follow-line')!.children]
        .map((part) => part.textContent?.trim())
        .join(' ');
    const button = () => el.querySelector<HTMLButtonElement>('app-follow-line button')!;
    return { fixture, text, button };
  };

  it('says why the person follows in the design’s words, or that they do not', async () => {
    const { fixture, text } = await render();
    const said: string[] = [];
    for (const why of [
      'assigned',
      'owner',
      'reported',
      'raised',
      'wrote',
      'mentioned',
      'chosen',
    ] as const) {
      fixture.componentInstance.follow.set({ following: true, why, hand: null, waiting: null });
      await fixture.whenStable();
      said.push(text());
    }
    fixture.componentInstance.follow.set({
      following: false,
      why: null,
      hand: null,
      waiting: null,
    });
    await fixture.whenStable();
    said.push(text());
    expect(said).toEqual([
      'You follow it: you are assigned. Following F',
      'You follow it: you own it. Following F',
      'You follow it: you reported it. Following F',
      'You follow it: you raised it. Following F',
      'You follow it: you wrote on it. Following F',
      'You follow it: you were mentioned. Following F',
      'You follow it: you chose to follow it. Following F',
      'You do not follow it. Follow F',
    ]);
  });

  it('is one ghost button with the eye, pressed while following, its F cap beside it, never inside', async () => {
    const { fixture, button } = await render();
    expect([
      button().getAttribute('aria-pressed'),
      button().getAttribute('aria-keyshortcuts'),
      button().classList.contains('wl-btn--ghost'),
      button().querySelector('app-icon') !== null,
      button().querySelector('app-key-cap'),
      button().nextElementSibling?.tagName.toLowerCase(),
    ]).toEqual(['true', 'F', true, true, null, 'app-key-cap']);
    const before = button();
    fixture.componentInstance.follow.set({
      following: false,
      why: null,
      hand: null,
      waiting: null,
    });
    await fixture.whenStable();
    expect([button() === before, button().getAttribute('aria-pressed')]).toEqual([true, 'false']);
  });

  it('asks its holder to turn it, and refuses a press while held', async () => {
    const { fixture, button } = await render();
    button().click();
    fixture.componentInstance.held.set(true);
    await fixture.whenStable();
    button().click();
    expect(fixture.componentInstance.toggled).toBe(1);
  });
});
