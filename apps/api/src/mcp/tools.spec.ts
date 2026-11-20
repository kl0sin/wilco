import type { ServerContext } from '@modelcontextprotocol/server';
import type { Logger } from '@nestjs/common';
import type { Access } from '../access/access.js';
import { Limiter } from '../http/limiter.js';
import { callAccess, type ToolContext } from './tools.js';

const access = {
  caller: {
    via: 'mcp',
    ip: null,
    userAgent: null,
    requestId: 'r-1',
    clientName: null,
    userId: 'u-1',
    credential: { kind: 'token', id: 't-1', scope: 'issues:read', projectIds: null },
  },
} as unknown as Access;
const warn = vi.fn();
const context = (userAgent: string | null, max = 10): ToolContext =>
  ({
    access,
    userAgent,
    calls: new Limiter(max, 60_000),
    logger: { warn } as unknown as Logger,
  }) as unknown as ToolContext;
const call = (envelope?: Record<string, unknown>) =>
  ({ mcpReq: { envelope } }) as unknown as ServerContext;

describe('callAccess', () => {
  it('names the client from the 2026-07-28 envelope, cleaned, and else from the User-Agent', () => {
    const named = callAccess(
      context('agent/1'),
      call({ 'io.modelcontextprotocol/clientInfo': { name: ' wilco\u0000-e2e‮ ' } }),
    );
    expect(named.caller).toEqual({ ...access.caller, clientName: 'wilco-e2e' });
    expect(callAccess(context('agent/1'), call()).caller.clientName).toBe('agent/1');
    expect(
      callAccess(
        context('n'.repeat(1024 * 1024)),
        call({ 'io.modelcontextprotocol/clientInfo': { name: '\u0000' } }),
      ).caller.clientName,
    ).toBe('n'.repeat(100));
    expect(callAccess(context(null), call()).caller.clientName).toBeNull();
    expect(access.caller.clientName).toBeNull();
  });
  it('counts each call against the token, and refuses one past the limit with a log line', () => {
    const limited = context('agent/1', 1);
    callAccess(limited, call());
    expect(() => callAccess(limited, call())).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ code: 'rate_limited' }) }),
    );
    expect(warn).toHaveBeenCalledWith({
      msg: 'mcp rate limited',
      limiter: 'calls',
      tokenId: 't-1',
      requestId: 'r-1',
    });
  });
});
