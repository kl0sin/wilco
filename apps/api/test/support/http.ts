import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { TEST_ORIGIN } from './env.js';

export type Person = { cookie: string; userId: string };

// Sends to `/api/v1` + `path` as the person, from wilco's own origin.
export function client(app: INestApplication, who: Person) {
  const send = (method: 'get' | 'post' | 'patch', path: string) =>
    request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Cookie', who.cookie)
      .set('Origin', TEST_ORIGIN);
  return {
    get: (path: string): request.Test => send('get', path),
    post: (path: string, body?: object): request.Test => send('post', path).send(body),
    patch: (path: string, body?: object): request.Test => send('patch', path).send(body),
  };
}
