// The entry point of Claude Desktop's add-on (apps/api/src/connect/mcpb.ts). It loads mcp-remote only for a real session, and mends two things in mcp-remote 0.16.7 that Desktop runs into:
// - Desktop first checks the protocol in a throw-away copy: its client "<server>-era-probe" asks `server/discover` (the 2026-07-28 protocol), on "method not found" finishes a 2025-11-25 `initialize` in the same copy, and then closes it (4 s at most). mcp-remote signs in as it starts, so that copy opened a browser window of its own, and the real one a second. Here `server/discover` is answered "method not found" and the era probe's `initialize` is answered at once, so the copy never loads mcp-remote and Desktop has its verdict (legacy) in a fraction of a second; mcp-remote starts only for a real session's first other message. A copy whose input closes before that ends with nothing started.
// - After Allow, mcp-remote closes its sign-in callback server and waits until every connection to it has ended, so an idle connection the browser kept open held `initialize` back for minutes. Here closing a server also ends its connections, as mcp-remote 0.17.0 does itself.
// - On Deny, mcp-remote answers its sign-in callback with a plain-text 400, "Authorization failed. You may close this window and return to the CLI.". Here that answer becomes a redirect to wilco's "Not connected" page (the --auth-success-url with ?result=denied), as Allow already lands on its "Connected".
// Desktop imports this file in its own process; it does not run `node bridge.mjs`, so nothing here starts a process. Its stdin is Desktop's: a stream of its own whose read, push, unshift, pause, resume, on, once and removeListener Desktop puts on process.stdin, so only those are used here (`off` would still be the real stdin's).
import { Server, ServerResponse } from 'node:http';

const close = Server.prototype.close;
Server.prototype.close = function (...args) {
  const result = close.apply(this, args);
  this.closeAllConnections();
  return result;
};

const success = process.argv.indexOf('--auth-success-url');
if (success !== -1 && process.argv[success + 1]) {
  const denied = new URL(process.argv[success + 1]);
  denied.searchParams.set('result', 'denied');
  const end = ServerResponse.prototype.end;
  // ponytail: matched on mcp-remote 0.16.7's own answer (a 400 to its /oauth/callback with `error`); check it again when mcp-remote is upgraded, or Deny falls back to the plain text.
  ServerResponse.prototype.end = function (...args) {
    const url = new URL(this.req?.url ?? '/', 'http://127.0.0.1');
    if (
      this.statusCode !== 400 ||
      this.headersSent ||
      url.pathname !== '/oauth/callback' ||
      !url.searchParams.has('error')
    )
      return end.apply(this, args);
    this.statusCode = 303;
    for (const name of this.getHeaderNames()) this.removeHeader(name);
    this.setHeader('Cache-Control', 'no-store');
    this.setHeader('Location', denied.href);
    return end.call(this);
  };
}

const stdin = process.stdin;
const reply = (body) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...body })}\n`);
let held = Buffer.alloc(0);
let probe = false;
const read = (chunk) => {
  held = Buffer.concat([held, chunk]);
  for (let end; (end = held.indexOf(10)) !== -1; held = held.subarray(end + 1)) {
    let message = null;
    try {
      message = JSON.parse(held.subarray(0, end).toString('utf8'));
    } catch {}
    // Once the era probe is answered, this copy only waits to be closed.
    if (probe) continue;
    // ponytail: matched by Desktop's client name; if Desktop renames it, the copy signs in again (two windows), no worse than before.
    if (
      message?.method === 'initialize' &&
      String(message.params?.clientInfo?.name).endsWith('-era-probe')
    ) {
      probe = true;
      reply({
        id: message.id,
        result: {
          protocolVersion: message.params.protocolVersion,
          capabilities: {},
          serverInfo: { name: 'wilco', version: '1.2.0' },
        },
      });
      continue;
    }
    if (message?.method !== 'server/discover') return start();
    if (message.id !== undefined)
      reply({ id: message.id, error: { code: -32601, message: 'Method not found' } });
  }
};
// Hands the input over unread: what is held goes back to the front of stdin, which flows again once mcp-remote listens to it.
const start = () => {
  stdin.removeListener('data', read);
  stdin.pause();
  stdin.unshift(held);
  const flow = (event) => {
    if (event !== 'data') return;
    stdin.removeListener('newListener', flow);
    process.nextTick(() => stdin.resume());
  };
  stdin.on('newListener', flow);
  // wilco's history names an MCP change by its client's User-Agent, which would otherwise be mcp-remote's "undici". Added here, as no argument on Desktop's command line holds a space.
  process.argv.push('--header', 'User-Agent:Claude Desktop');
  import('./node_modules/mcp-remote/dist/proxy.js').catch((error) => {
    console.error(error);
    process.exit(1);
  });
};
stdin.on('data', read);
