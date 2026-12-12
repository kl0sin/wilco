import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ToastClear, liftToast } from './toast-clear';

@Component({
  imports: [ToastClear],
  template: `@if (shown()) {
    <div appToastClear>Save</div>
  }`,
})
class Host {
  readonly shown = signal(true);
}

describe('ToastClear', () => {
  const lift = () => document.documentElement.style.getPropertyValue('--toast-lift');
  afterEach(() => vi.restoreAllMocks());

  it('lifts the toast above actions at the window’s bottom, not above actions higher up, and lets go when they go', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const actions = (fixture.nativeElement as HTMLElement).querySelector('div')!;
    const rect = vi.spyOn(actions, 'getBoundingClientRect');
    rect.mockReturnValue({ top: innerHeight - 52.5, bottom: innerHeight - 12 } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('53px');
    rect.mockReturnValue({ top: 100, bottom: 140 } as DOMRect);
    window.dispatchEvent(new Event('resize'));
    expect(lift()).toBe('0px');
    fixture.componentInstance.shown.set(false);
    await fixture.whenStable();
    expect(lift()).toBe('');
  });

  it('keeps the highest lift asked for while two parts ask', () => {
    const root = document.documentElement;
    const bar = {};
    const form = {};
    liftToast(root, bar, 103);
    liftToast(root, form, 60);
    expect(lift()).toBe('103px');
    liftToast(root, bar, null);
    expect(lift()).toBe('60px');
    liftToast(root, form, null);
    expect(lift()).toBe('');
  });
});
