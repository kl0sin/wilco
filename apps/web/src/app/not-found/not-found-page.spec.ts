import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NotFoundPage } from './not-found-page';

describe('NotFoundPage', () => {
  it('says the page is not found and links to the start page', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(NotFoundPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const headings = element.querySelectorAll('h1');
    expect(headings.length).toBe(1);
    expect(headings[0]?.textContent?.trim()).toBe('Page not found');
    const link = element.querySelector('a');
    expect(link?.textContent?.trim()).toBe('Go to the start page');
    expect(link?.getAttribute('href')).toBe('/');
  });
});
