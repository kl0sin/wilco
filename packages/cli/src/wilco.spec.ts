import { describe, expect, it } from 'vitest';
import { AUTH, CliError, REFUSED } from './errors.js';
import { callTool, connect, type ToolClient } from './wilco.js';

// A stand-in for the SDK client: the tools it lists, and what a call does.
function fake(
  tools: string[],
  call: (name: string) => Promise<unknown>,
): ToolClient & { listed: number } {
  const client = {
    listed: 0,
    callTool: ({ name }: { name: string }) => call(name),
    listTools: async () => {
      client.listed += 1;
      return { tools: tools.map((name) => ({ name, inputSchema: { type: 'object' } })) };
    },
  };
  return client as unknown as ToolClient & { listed: number };
}
const none = () => null;
const thrown = () => Promise.reject(new Error('MCP error -32602: Tool delete_issue not found'));

describe('callTool', () => {
  it('answers the structured content', async () => {
    const client = fake(['list_projects'], async () => ({
      content: [{ type: 'text', text: 'DSP  Dispatch' }],
      structuredContent: { projects: [{ key: 'DSP' }] },
    }));
    expect(await callTool(client, 'list_projects', {}, none)).toEqual({
      structured: { projects: [{ key: 'DSP' }] },
      text: 'DSP  Dispatch',
    });
    expect(client.listed).toBe(0);
  });

  it("says wilco's own words for a refusal, not the hints meant for an assistant", async () => {
    const client = fake(['transition_issue'], async () => ({
      isError: true,
      content: [{ type: 'text', text: 'DSP-12 cannot move to "Shipped". Call get_issue …' }],
      structuredContent: {
        error: { code: 'unknown_status', message: 'DSP-12 cannot move to "Shipped".' },
      },
    }));
    await expect(callTool(client, 'transition_issue', {}, none)).rejects.toMatchObject({
      message: 'DSP-12 cannot move to "Shipped".',
      exitCode: REFUSED,
      code: 'unknown_status',
    });
  });

  it('ends a message the service wrote without a full stop with one', async () => {
    const client = fake(['get_issue'], async () => ({
      isError: true,
      content: [{ type: 'text', text: 'Issue not found. Check the key, or call search_issues.' }],
      structuredContent: { error: { code: 'issue_not_found', message: 'Issue not found' } },
    }));
    await expect(callTool(client, 'get_issue', {}, none)).rejects.toMatchObject({
      message: 'Issue not found.',
    });
  });

  it('says an older wilco does not have the tool yet', async () => {
    const client = fake(['create_issue', 'list_projects'], thrown);
    await expect(callTool(client, 'delete_issue', {}, none)).rejects.toMatchObject({
      message: 'This wilco does not have delete_issue yet. Ask whoever runs it to upgrade it.',
      exitCode: REFUSED,
    });
  });

  it('also when the server answers an unknown tool as an error result', async () => {
    const client = fake(['create_issue'], async () => ({
      isError: true,
      content: [{ type: 'text', text: 'Tool start_issue not found' }],
    }));
    await expect(callTool(client, 'start_issue', {}, none)).rejects.toMatchObject({
      message: 'This wilco does not have start_issue yet. Ask whoever runs it to upgrade it.',
    });
  });

  it('says the token only reads when no tool that writes is offered', async () => {
    const client = fake(['list_projects', 'get_issue'], thrown);
    await expect(callTool(client, 'add_comment', {}, none)).rejects.toMatchObject({
      message: expect.stringMatching(/^This token only reads\./),
      exitCode: REFUSED,
    });
  });

  it('puts a failure the connection saw (a revoked token) before anything else', async () => {
    const client = fake([], thrown);
    const revoked = new CliError('This token is not valid.', AUTH);
    await expect(callTool(client, 'get_issue', {}, () => revoked)).rejects.toBe(revoked);
    expect(client.listed).toBe(0);
  });

  it("passes a thrown error's message on when the tool is there", async () => {
    const client = fake(['get_issue'], () => Promise.reject(new Error('Request timed out')));
    await expect(callTool(client, 'get_issue', {}, none)).rejects.toMatchObject({
      message: 'Request timed out',
      exitCode: REFUSED,
    });
  });
});

describe('connect', () => {
  it('says a token with a control character is not valid, before it sends anything', async () => {
    for (const token of ['wl_ab\ncd', 'wl_ab\u0007cd', 'wl ab'])
      await expect(connect({ url: 'http://127.0.0.1:9', token }, '0.0.0')).rejects.toMatchObject({
        message:
          'This token is not valid. Create a new one under "Connect your assistant" in wilco, then run wilco login again.',
        exitCode: AUTH,
      });
  });
});
