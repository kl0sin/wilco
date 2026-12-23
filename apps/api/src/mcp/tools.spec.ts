import type { ServerContext } from '@modelcontextprotocol/server';
import type { Logger } from '@nestjs/common';
import type { Access } from '../access/access.js';
import { Limiter } from '../http/limiter.js';
import { bodyCursorOf, callAccess, registerTools, type ToolContext } from './tools.js';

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
    attachments: { maxBytes: 25 * 1024 * 1024 }, // request_upload's description names it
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

describe('bodyCursorOf', () => {
  it('answers the slice cursor of a cursor made for this version', () => {
    expect(bodyCursorOf('3.MTAwMDA', 3)).toBe('MTAwMDA');
  });
  it.each([
    ['2.MTAwMDA', 3], // made for another version
    ['MTAwMDA', 3], // no version
    ['03.MTAwMDA', 3], // not the version as written
    ['3.', 3],
    ['.MTAwMDA', 3],
    ['3.MTAw.MDA', 3],
    ['x.MTAwMDA', 3],
  ])('refuses %j for version %i with invalid_cursor', (cursor, version) => {
    expect(() => bodyCursorOf(cursor, version)).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'invalid_cursor',
          message: 'The cursor is not valid.',
        }),
      }),
    );
  });
});

describe('the tools that write text', () => {
  it('say how to mention a person: find_users and the stored form, and that a bare @Name is text', () => {
    const descriptions = new Map<string, string>();
    const server = {
      registerTool: (name: string, config: { description?: string }) =>
        descriptions.set(name, config.description ?? ''),
      registerResource: () => undefined,
      registerPrompt: () => undefined,
    };
    const writing = {
      ...access,
      caller: {
        ...access.caller,
        credential: { ...access.caller.credential, scope: 'issues:write' },
      },
    } as unknown as Access;
    registerTools(server as never, { ...context(null), access: writing });
    const writers = [
      'add_comment',
      'edit_comment',
      'create_issue',
      'update_issue',
      'post_status_update',
    ];
    for (const name of writers)
      expect(descriptions.get(name), name).toContain(
        'find them with find_users and write [@Name](mention:user/<their id>); a bare @Name is plain text',
      );
    expect(
      [...descriptions].filter(
        ([name, text]) => !writers.includes(name) && text.includes('mention:user'),
      ),
    ).toEqual([]);
  });
});

describe('get_for_you', () => {
  it('is a read tool for every token, reading For you for the token’s person and stamping nothing', async () => {
    type Handler = (args: object, ctx: ServerContext) => Promise<{ content: { text: string }[] }>;
    const tools = new Map<
      string,
      { config: { annotations?: { readOnlyHint?: boolean } }; run: Handler }
    >();
    const server = {
      registerTool: (
        name: string,
        config: { annotations?: { readOnlyHint?: boolean } },
        run: Handler,
      ) => tools.set(name, { config, run }),
      registerResource: () => undefined,
      registerPrompt: () => undefined,
    };
    const read = vi.fn().mockResolvedValue({
      readAt: '2026-11-30T09:00:00.000Z',
      look: null,
      needs: [],
      follow: [],
      work: { progress: [], next: [], waiting: [], blocked: [], done: [] },
      coming: { today: '2026-11-30', sprints: [], releases: [], requests: [] },
      older: { needs: false, follow: false, work: false },
    });
    const look = vi.fn();
    registerTools(server as never, { ...context(null), forYou: { read, look } } as never);
    const tool = tools.get('get_for_you');
    expect(tool?.config.annotations?.readOnlyHint).toBe(true);
    // It says where the person was mentioned and what waits on their answer, as the page does.
    const described = tool ? (tool.config as { description?: string }).description : undefined;
    expect(described).toMatch(/where you were mentioned.*"waiting on your answer"/);
    expect(described).toMatch(/your work across projects.*what is coming/);
    // "Done lately:" is not open work (CS D3 review).
    expect(described).toMatch(/your work in "In progress:".*"Done lately:"/);
    expect(described).not.toMatch(/open work/);
    const answer = await tool?.run({}, call());
    expect(answer?.content[0]?.text).toBe('Nothing needs you.');
    expect(read).toHaveBeenCalledWith(
      expect.objectContaining({ caller: expect.objectContaining({ userId: 'u-1' }) }),
      {},
    );
    expect(look).not.toHaveBeenCalled();
  });
});

describe('the release tools', () => {
  const names = (scope: 'issues:read' | 'issues:write') => {
    const registered: string[] = [];
    const server = {
      registerTool: (name: string) => registered.push(name),
      registerResource: () => undefined,
      registerPrompt: () => undefined,
    };
    const as = {
      ...access,
      caller: { ...access.caller, credential: { ...access.caller.credential, scope } },
    } as unknown as Access;
    registerTools(server as never, { ...context(null), access: as });
    return registered;
  };
  const writes = [
    'create_release',
    'update_release',
    'set_release',
    'ship_release',
    'set_release_notes',
    'answer_release_suggestion',
  ];

  it('offers the reads to every token and the writes to issues:write only', () => {
    const read = names('issues:read');
    expect(read).toEqual(expect.arrayContaining(['list_releases', 'get_release']));
    for (const name of writes) expect(read).not.toContain(name);
    expect(names('issues:write')).toEqual(expect.arrayContaining(writes));
  });
});
