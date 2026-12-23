import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Login } from './config.js';
import { AUTH, CliError, REFUSED } from './errors.js';

export type Answer = { structured: Record<string, unknown>; text: string }; // text: the tool's own words, written for an assistant
export type Wilco = {
  call(tool: string, args?: Record<string, unknown>): Promise<Answer>;
  instructions: string; // what /mcp tells a client first: whom the token works as and what it may do
  close(): Promise<void>;
};

// wilco's own words for a refusal of fields, which name none (apps/api/src/http/api-error.ts).
const NOT_VALID = 'Some fields are not valid.';

// What `call` needs of the SDK's client; the unit tests hand it a stand-in.
export type ToolClient = Pick<Client, 'callTool' | 'listTools'>;

// A thrown call (not wilco's own refusal, which comes as an isError result) to a tool the server does not list: an older wilco, or a token that only reads, which is offered no tool that writes.
async function missing(client: ToolClient, tool: string): Promise<CliError | null> {
  const listed = await client.listTools().catch(() => null);
  if (listed === null || listed.tools.some((each) => each.name === tool)) return null;
  const writes = listed.tools.some((each) => each.name === 'create_issue');
  return new CliError(
    writes
      ? `This wilco does not have ${tool} yet. Ask whoever runs it to upgrade it.`
      : 'This token only reads. Create one that may read and change issues under "Connect your assistant" in wilco, then run wilco login again.',
    REFUSED,
  );
}

// One tool call: its structured answer, or a CliError with wilco's own words (`structuredContent.error.message`, not the text, which adds steps meant for an assistant).
export async function callTool(
  client: ToolClient,
  tool: string,
  args: Record<string, unknown>,
  failed: () => CliError | null,
): Promise<Answer> {
  let result: Awaited<ReturnType<ToolClient['callTool']>>;
  try {
    result = await client.callTool({ name: tool, arguments: args });
  } catch (error) {
    throw (
      failed() ??
      (await missing(client, tool)) ??
      new CliError(error instanceof Error ? error.message : String(error), REFUSED)
    );
  }
  const structured = (result.structuredContent ?? {}) as Record<string, unknown>;
  const first = Array.isArray(result.content) ? result.content[0] : undefined;
  const text = first?.type === 'text' ? first.text : '';
  if (result.isError) {
    const coded = structured['error'] as
      { code?: string; message?: string; fields?: Record<string, string> } | undefined;
    if (coded === undefined) {
      const gone = await missing(client, tool);
      if (gone) throw gone;
    }
    // A service's message may end without a full stop ("Issue not found"): a sentence gets one. Its "Some fields are not valid." names no field, so the fields it refused are named after it (the tool's text names them only for an assistant).
    const fields = Object.keys(coded?.fields ?? {});
    const said =
      coded?.message === NOT_VALID && fields.length > 0
        ? `Some fields are not valid: ${fields.join(', ')}.`
        : (coded?.message ?? (text || `wilco refused ${tool}`)).replace(/([^.!?])$/, '$1.');
    throw new CliError(said, REFUSED, coded?.code);
  }
  return { structured, text };
}

// A body wilco answers a refused HTTP request with: its own `{ message }`, or the SDK guards' JSON-RPC `{ error: { message } }`.
function said(body: unknown): string | null {
  const record = (body ?? {}) as { message?: unknown; error?: { message?: unknown } };
  const message = record.message ?? record.error?.message;
  return typeof message === 'string' && message !== '' ? message : null;
}

const READS = /^(get|list|search|find)_/;
const UNSENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']); // the request never left this computer

// Connects to `<url>/mcp` with the token as a bearer. Every request goes through a fetch that keeps the first refusal (a 401 for a bad token, a 403, a 429) with wilco's own words, or the network failure, so the error says that instead of the SDK's. The token is only ever sent as the header.
export async function connect({ url, token, auth }: Login, version: string): Promise<Wilco> {
  // A token is visible ASCII; anything else (a pasted line break, a control character) would fail as a header and read as a network error.
  if (!/^[\x21-\x7e]+$/.test(token))
    throw new CliError(
      'This token is not valid. Create a new one under "Connect your assistant" in wilco, then run wilco login again.',
      AUTH,
    );
  let failure: CliError | null = null;
  let calling: string | null = null; // the tool being called, once connected
  const watched: typeof fetch = async (input, init) => {
    let response: Response;
    try {
      response = await fetch(input, init);
    } catch (error) {
      const cause = (error as { cause?: { code?: string } }).cause?.code;
      const at = `wilco at ${url}${cause ? ` (${cause})` : ''}`;
      // A call that broke after it was sent (not refused, not an unknown host) may have been carried out: a change is to be looked at, not sent again blindly.
      failure ??= new CliError(
        calling !== null && !READS.test(calling) && !UNSENT.has(cause ?? '')
          ? `The connection to ${at} broke before it answered. The change may have been made: look before you run this again.`
          : `Cannot reach ${at}. Check the address and your connection.`,
        AUTH,
      );
      throw error;
    }
    // A GET (the event stream a server may not offer) and a DELETE (the goodbye) are the SDK's to judge.
    if (!response.ok && (init?.method ?? 'GET') === 'POST') {
      const body: unknown = await response
        .clone()
        .json()
        .catch(() => null);
      failure ??= new CliError(
        (response.status === 401 && auth === 'browser'
          ? `wilco no longer takes your sign-in to ${url}: it ended or was revoked. Run wilco login again.`
          : null) ??
          said(body) ??
          `wilco at ${url} answered ${response.status}${response.statusText ? ` ${response.statusText}` : ''}. Check the address.`,
        AUTH,
      );
    }
    return response;
  };
  const client = new Client({ name: 'wilco-cli', version });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    fetch: watched,
    requestInit: {
      // The history names the client by its User-Agent: "over MCP (wilco-cli)".
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'wilco-cli' },
    },
  });
  try {
    await client.connect(transport);
  } catch (error) {
    throw (
      failure ??
      new CliError(
        `Cannot talk to wilco at ${url}: ${error instanceof Error ? error.message : String(error)}`,
        AUTH,
      )
    );
  }
  return {
    call: (tool, args = {}) => {
      calling = tool;
      return callTool(client, tool, args, () => failure);
    },
    instructions: client.getInstructions() ?? '',
    close: () => client.close().catch(() => undefined),
  };
}
