import {
  Agent,
  type IncomingHttpHeaders,
  type OutgoingHttpHeaders,
  request as httpRequest,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { TEST_ORIGIN } from './env.js';

export type Person = { cookie: string; userId: string };

// Sends to `/api/v1` + `path` as the person, from wilco's own origin.
export function client(app: INestApplication, who: Person) {
  const send = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string) =>
    request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Cookie', who.cookie)
      .set('Origin', TEST_ORIGIN);
  return {
    get: (path: string): request.Test => send('get', path),
    post: (path: string, body?: object): request.Test => send('post', path).send(body),
    patch: (path: string, body?: object): request.Test => send('patch', path).send(body),
    put: (path: string, body?: object): request.Test => send('put', path).send(body),
    delete: (path: string): request.Test => send('delete', path),
  };
}

// Posts a body in 1 kB pieces, as a browser would, on a kept-alive connection (Node closes a `Connection: close` one after an early answer, and a client still sending then sees the connection reset), with exactly the headers given (Content-Type included). `chunked` streams it with no content-length, and with `end` false leaves it open, as a client still sending would, so the answer must come before its end. Raw node:http, because supertest would add a Content-Length beside Transfer-Encoding.
export function rawPost(
  app: INestApplication,
  path: string,
  body: string,
  {
    headers = {},
    chunked = false,
    end = true,
  }: { headers?: OutgoingHttpHeaders; chunked?: boolean; end?: boolean } = {},
): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  const agent = new Agent({ keepAlive: true });
  return new Promise<{ status: number; headers: IncomingHttpHeaders; body: string }>(
    (resolve, reject) => {
      const { port } = app.getHttpServer().address() as AddressInfo;
      const client = httpRequest(
        {
          host: '127.0.0.1',
          port,
          path,
          method: 'POST',
          agent,
          headers: {
            ...headers,
            ...(chunked
              ? { 'Transfer-Encoding': 'chunked' }
              : { 'Content-Length': String(Buffer.byteLength(body)) }),
          },
        },
        (response) => {
          let text = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => (text += chunk));
          response.on('end', () =>
            resolve({ status: response.statusCode ?? 0, headers: response.headers, body: text }),
          );
          response.on('error', reject);
        },
      );
      client.on('error', reject);
      for (let at = 0; at < body.length; at += 1024) client.write(body.slice(at, at + 1024));
      if (end) client.end();
    },
  ).finally(() => agent.destroy());
}
