import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { INestApplication } from '@nestjs/common';
import { type CreatedToken, type CreateToken, createdTokenSchema } from '@wilco/contracts';
import request from 'supertest';
import { client, type Person } from './http.js';

export type Era = 'legacy' | 'modern';
export const ERAS: readonly Era[] = ['legacy', 'modern'];

// Creates a token through POST /tokens as the person and answers it with its secret.
export async function tokenFor(
  app: INestApplication,
  who: Person,
  fields?: Partial<CreateToken>,
): Promise<CreatedToken> {
  const body = { name: 'Assistant', scope: 'issues:read', expiresInDays: 30, ...fields };
  return createdTokenSchema.parse((await client(app, who).post('/tokens', body).expect(201)).body);
}

// An SDK client on http://localhost:<port>/mcp (or `path`, e.g. /mcp/oauth) with the bearer, named `wilco-e2e` and sending `User-Agent: wilco-e2e-agent/1`; `modern` pins 2026-07-28, `legacy` is the SDK's default 2025 handshake.
export async function mcpClient(
  app: INestApplication,
  secret: string,
  era: Era,
  name = 'wilco-e2e',
  path = '/mcp',
): Promise<Client> {
  const { port } = app.getHttpServer().address() as AddressInfo;
  const transport = new StreamableHTTPClientTransport(new URL(`http://localhost:${port}${path}`), {
    requestInit: {
      headers: { Authorization: `Bearer ${secret}`, 'User-Agent': 'wilco-e2e-agent/1' },
    },
  });
  const mcp = new Client(
    { name, version: '0.0.1' },
    era === 'modern' ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {},
  );
  await mcp.connect(transport);
  return mcp;
}

// A tool call, flattened: isError, the first text block, the structured content.
export async function callTool(
  mcp: Client,
  name: string,
  args?: Record<string, unknown>,
): Promise<{ isError: boolean; text: string; structured: Record<string, unknown> | undefined }> {
  const result = await mcp.callTool({ name, arguments: args ?? {} });
  const first = result.content[0];
  return {
    isError: result.isError === true,
    text: first?.type === 'text' ? first.text : '',
    structured: result.structuredContent as Record<string, unknown> | undefined,
  };
}

// A raw POST to /mcp with Host: localhost and the Accept and Content-Type the transport needs. The 2025-11-25 version header lets a single legacy request be served without a handshake, as a stateless 2025 client may send it.
export function mcpPost(app: INestApplication, path = '/mcp'): request.Test {
  return request(app.getHttpServer())
    .post(path)
    .set('Host', 'localhost')
    .set('Accept', 'application/json, text/event-stream')
    .set('Content-Type', 'application/json')
    .set('MCP-Protocol-Version', '2025-11-25');
}

// A legacy tools/list body, the smallest valid request.
export const LIST_TOOLS: object = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
