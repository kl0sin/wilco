import { TestBed } from '@angular/core/testing';
import type { Readiness } from '@wilco/contracts';
import { ReadinessClient } from './readiness.client';
import { StatusPage } from './status-page';

async function render(answer: Readiness | null): Promise<string> {
  TestBed.configureTestingModule({
    providers: [{ provide: ReadinessClient, useValue: { get: () => Promise.resolve(answer) } }],
  });
  const fixture = TestBed.createComponent(StatusPage);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('StatusPage', () => {
  it.each([
    [
      { status: 'ready', database: 'up', migrations: 'current' },
      'The API and the database are ready.',
    ],
    [
      { status: 'not_ready', database: 'down', migrations: 'unknown' },
      'The API is running, but it cannot reach the database.',
    ],
    [
      { status: 'not_ready', database: 'up', migrations: 'pending' },
      'The API is running, but the database is waiting for migrations.',
    ],
    [
      { status: 'not_ready', database: 'up', migrations: 'unknown' },
      'The API is running, but the database is waiting for migrations.',
    ],
    [null, 'The API cannot be reached.'],
  ] as const)('explains %j', async (answer, sentence) => {
    expect(await render(answer)).toContain(sentence);
  });

  it('announces the sentence in a live region', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ReadinessClient, useValue: { get: () => Promise.resolve(null) } }],
    });
    const fixture = TestBed.createComponent(StatusPage);
    await fixture.whenStable();
    const region = (fixture.nativeElement as HTMLElement).querySelector('[role="status"]');
    expect(region?.textContent).toContain('The API cannot be reached.');
  });

  it('has one page heading', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ReadinessClient, useValue: { get: () => Promise.resolve(null) } }],
    });
    const fixture = TestBed.createComponent(StatusPage);
    await fixture.whenStable();
    const headings = (fixture.nativeElement as HTMLElement).querySelectorAll('h1');
    expect(headings.length).toBe(1);
    expect(headings[0]?.textContent?.trim()).toBe('Status');
  });
});
