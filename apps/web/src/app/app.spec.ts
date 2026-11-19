import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';
import { ReadinessClient } from './status/readiness.client';

describe('App', () => {
  it('creates the app', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it.each([
    ['/', 'Status – wilco'],
    ['/nowhere', 'Page not found – wilco'],
  ])('titles %s as %s', async (url, title) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: ReadinessClient, useValue: { get: () => Promise.resolve(null) } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    expect(document.title).toBe(title);
  });
});
