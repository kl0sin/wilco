import { TestBed } from '@angular/core/testing';
import { ToastService } from './toast.service';
import { Toasts } from './toasts';

it('shows one message until it is dismissed or replaced', async () => {
  const fixture = TestBed.createComponent(Toasts);
  const el = fixture.nativeElement as HTMLElement;
  const toasts = TestBed.inject(ToastService);
  const shown = async () => {
    await fixture.whenStable();
    return [...el.querySelectorAll('[role="alert"]')].map((alert) =>
      alert.querySelector('p')?.textContent?.trim(),
    );
  };
  expect(await shown()).toEqual([]);
  toasts.show('Your change was not saved. Try again.');
  expect(await shown()).toEqual(['Your change was not saved. Try again.']);
  toasts.show('This issue changed while you were editing. Your change was not saved.');
  expect(await shown()).toEqual([
    'This issue changed while you were editing. Your change was not saved.',
  ]);
  el.querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
  expect(await shown()).toEqual([]);
});
