import { TestBed } from '@angular/core/testing';
import { declared } from '../ui/atoms/testing';
import { ConflictBanner } from './conflict-banner';

describe('ConflictBanner', () => {
  it('says the sentence as an alert, with the sign hidden and Dismiss outside the alert', async () => {
    const fixture = TestBed.createComponent(ConflictBanner);
    fixture.componentRef.setInput('message', 'This issue changed while you were editing.');
    const dismissed = vi.fn();
    fixture.componentInstance.dismissed.subscribe(dismissed);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const alert = el.querySelector('[role="alert"]');
    const dismiss = el.querySelector('button') as HTMLButtonElement;
    expect([
      alert?.textContent?.trim(),
      alert?.contains(dismiss),
      el.querySelector('app-icon')?.getAttribute('aria-hidden'),
      dismiss.textContent?.trim(),
    ]).toEqual(['This issue changed while you were editing.', false, 'true', 'Dismiss']);
    dismiss.click();
    expect(dismissed).toHaveBeenCalledTimes(1);
  });
  it('keeps the wider padding on the side the sentence starts, in either direction', async () => {
    const fixture = TestBed.createComponent(ConflictBanner);
    fixture.componentRef.setInput('message', 'Changed.');
    await fixture.whenStable();
    const banner = (fixture.nativeElement as HTMLElement).querySelector('.banner')!;
    expect([
      declared(banner, 'padding-block'),
      declared(banner, 'padding-inline'),
      declared(banner, 'padding'),
    ]).toEqual(['var(--space-10)', 'var(--space-16) var(--space-10)', '']);
  });
  it('renders the alert anew for each conflict it counts, and keeps Dismiss where it is', async () => {
    const fixture = TestBed.createComponent(ConflictBanner);
    fixture.componentRef.setInput('message', 'Changed.');
    fixture.componentRef.setInput('count', 1);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const parts = () => [el.querySelector('[role="alert"]'), el.querySelector('button')];
    const [alert, dismiss] = parts();
    fixture.componentRef.setInput('count', 2);
    await fixture.whenStable();
    const [again, still] = parts();
    expect([again !== null && again !== alert, still === dismiss]).toEqual([true, true]);
  });
  it('says the sentence it is given, so a comment’s conflict replaces the issue’s in a new alert (comments plan Task 3.8)', async () => {
    const fixture = TestBed.createComponent(ConflictBanner);
    fixture.componentRef.setInput(
      'message',
      'This issue changed while you were editing. Your change was not saved.',
    );
    fixture.componentRef.setInput('count', 1);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const first = el.querySelector('[role="alert"]');
    fixture.componentRef.setInput(
      'message',
      'This comment changed while you were editing. Your change was not saved.',
    );
    fixture.componentRef.setInput('count', 2);
    await fixture.whenStable();
    const again = el.querySelector('[role="alert"]');
    expect([again !== first, again?.textContent?.trim()]).toEqual([
      true,
      'This comment changed while you were editing. Your change was not saved.',
    ]);
  });
});
