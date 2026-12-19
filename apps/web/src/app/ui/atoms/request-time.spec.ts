import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RequestMark } from './request-mark';
import { RequestTime, type RequestTimeWords } from './request-time';

@Component({
  imports: [RequestMark, RequestTime],
  template: `<app-request-mark [mark]="'Northwind'" /><app-request-time
      [time]="time()"
      [short]="short()"
    />`,
})
class Host {
  readonly time = signal<RequestTimeWords>({ text: 'Waiting 19 h', short: null, tone: 'plain' });
  readonly short = signal(false);
}

describe('RequestMark and RequestTime', () => {
  it('draws the mark with its name as its title, and the time in its tone, short on request', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const mark = el.querySelector('app-request-mark')!;
    const time = el.querySelector('app-request-time')!;
    expect([mark.textContent?.trim(), mark.getAttribute('title')]).toEqual([
      'Northwind',
      'Northwind',
    ]);
    const seen: (string | null | undefined)[][] = [];
    const look = () =>
      seen.push([
        time.getAttribute('data-tone'),
        time.querySelector(time.hasAttribute('data-short') ? '.short' : '.full')?.textContent,
      ]);
    look();
    fixture.componentInstance.time.set({
      text: 'Reply due in 40 min',
      short: 'Due in 40 min',
      tone: 'soon',
    });
    fixture.componentInstance.short.set(true);
    await fixture.whenStable();
    look();
    fixture.componentInstance.time.set({ text: 'Solve 2 h late', short: '2 h late', tone: 'late' });
    fixture.componentInstance.short.set(false);
    await fixture.whenStable();
    look();
    expect(seen).toEqual([
      ['plain', 'Waiting 19 h'],
      ['soon', 'Due in 40 min'],
      ['late', 'Solve 2 h late'],
    ]);
  });
});
