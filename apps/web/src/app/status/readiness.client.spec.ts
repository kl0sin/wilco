import { TestBed } from '@angular/core/testing';
import { ReadinessClient } from './readiness.client';

const ready = { status: 'ready', database: 'up', migrations: 'current' };
const down = { status: 'not_ready', database: 'down', migrations: 'unknown' };

describe('ReadinessClient', () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  function answer(response: Promise<Response>): Promise<unknown> {
    globalThis.fetch = () => response;
    return TestBed.inject(ReadinessClient).get();
  }

  it('returns the readiness from a 200', async () => {
    expect(await answer(Promise.resolve(Response.json(ready)))).toEqual(ready);
  });

  it('returns the readiness from a 503', async () => {
    expect(await answer(Promise.resolve(Response.json(down, { status: 503 })))).toEqual(down);
  });

  it('returns null for a body that is not JSON', async () => {
    expect(await answer(Promise.resolve(new Response('Bad Gateway', { status: 502 })))).toBeNull();
  });

  it('returns null for a body that does not match the schema', async () => {
    expect(await answer(Promise.resolve(Response.json({ status: 'fine' })))).toBeNull();
  });

  it('returns null when the request fails', async () => {
    expect(await answer(Promise.reject(new TypeError('Failed to fetch')))).toBeNull();
  });
});
