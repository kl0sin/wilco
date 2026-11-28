import { TestBed } from '@angular/core/testing';
import { IdeasPage } from './ideas-page';

describe('IdeasPage', () => {
  it('is the board’s own page, its chunk marked by its host class, with the header’s heading and lead', async () => {
    const fixture = TestBed.createComponent(IdeasPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const words = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
    expect([
      el.classList.contains('wl-ideas-page'),
      words(el.querySelector('h1')),
      words(el.querySelector('app-page-header p')),
    ]).toEqual([true, 'Ideas', 'What the business asked for, and how far each thing has come.']);
  });
});
