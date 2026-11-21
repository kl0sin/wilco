// Checks a running wilco's /mcp with the SDK client in both protocol eras: the revision each negotiates, the tool list, list_projects and get_project_schema, and with WILCO_SMOKE_PROJECT set, creating an issue there and moving it to the first in-progress status. It reads the address and the token from the environment, never from arguments, so the secret stays out of process lists and shell history. It catches what CI cannot: the proxy, TLS and the Host header of a real install. It prints no header and no argument, so the secret is never printed.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const address = process.env['WILCO_MCP_URL'];
const token = process.env['WILCO_TOKEN'];
const project = process.env['WILCO_SMOKE_PROJECT'];
if (!address || !token) {
  console.error('Set WILCO_MCP_URL (for example https://wilco.example.com/mcp) and WILCO_TOKEN.');
  process.exit(1);
}

type Era = 'legacy' | 'modern';

async function smoke(era: Era, url: URL, secret: string): Promise<void> {
  const client = new Client(
    { name: 'wilco-smoke', version: '1' },
    era === 'modern' ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : undefined,
  );
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${secret}` } },
    }),
  );
  try {
    const say = (line: string) => console.log(`${era}: ${line}`);
    say(`protocol ${client.getNegotiatedProtocolVersion()}`);
    const { tools } = await client.listTools();
    say(
      `${tools.length} tools: ${tools
        .map((tool) => tool.name)
        .sort()
        .join(', ')}`,
    );
    const call = async (
      name: string,
      args: Record<string, unknown> = {},
    ): Promise<Record<string, unknown>> => {
      const result = await client.callTool({ name, arguments: args });
      if (result.isError)
        throw new Error(
          `${name} answered an error: ${JSON.stringify(result.structuredContent ?? result.content)}`,
        );
      return (result.structuredContent ?? {}) as Record<string, unknown>;
    };
    const projects = (await call('list_projects')).projects as { key: string }[];
    say(`list_projects: ${projects.map((p) => p.key).join(', ') || 'none'}`);
    const first = projects[0];
    if (first)
      say(
        `get_project_schema ${first.key}: ${((await call('get_project_schema', { project: first.key })).statuses as unknown[]).length} statuses`,
      );
    if (project) {
      const schema = await call('get_project_schema', { project });
      const working = (schema.statuses as { name: string; category: string }[]).find(
        (status) => status.category === 'in_progress',
      );
      const created = (
        await call('create_issue', { project, title: `Smoke ${era} ${new Date().toISOString()}` })
      ).issue as { key: string; version: number };
      say(`create_issue: ${created.key}`);
      if (working) {
        const moved = (
          await call('transition_issue', {
            key: created.key,
            version: created.version,
            to: working.name,
          })
        ).issue as { status: { name: string } };
        say(`transition_issue: ${created.key} is ${moved.status.name}`);
      }
    }
  } finally {
    await client.close();
  }
}

let failed = false;
for (const era of ['legacy', 'modern'] as const) {
  try {
    await smoke(era, new URL(address), token);
  } catch (error) {
    failed = true;
    console.error(`${era}: FAILED: ${error instanceof Error ? error.message : String(error)}`);
  }
}
process.exit(failed ? 1 : 0);
