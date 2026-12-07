import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { Logger } from '@nestjs/common';
import type { Config } from '../config/config.js';
import { genericBody, sendError } from '../http/error-body.js';
import { oauthBase } from '../oauth/rules.js';

// Claude Desktop's add-on for this install (connect-simple prototype; the bridge proof in .superpowers/sdd/desktop-connect/scout.md): a .mcpb, which is a zip of the pinned mcp-remote bridge, its small entry point bridge.mjs and a manifest that names this install's /mcp/oauth. The bridge signs in through the browser on first start and keeps its own token in the person's home, so the file holds no secret, only the public address.

export const MCPB_PATH = '/connect/wilco.mcpb';
// package.json, package-lock.json, bridge.mjs, icon.png and, after `npm ci --omit=dev` (the image's build stage), node_modules. The same folder from src (tests) and dist (the image).
export const MCPB_DIR = join(import.meta.dirname, '../../mcpb');
// Desktop starts bridge.mjs, which loads mcp-remote only for a real session (its own comment says why).
const ENTRY = 'bridge.mjs';
const PROXY = 'node_modules/mcp-remote/dist/proxy.js';
const ICON = 'icon.png';
// Claude Desktop fills this in with the folder it unpacked the add-on to.
const HERE = '$' + '{__dirname}';

export function mcpbManifest(baseUrl: string): Record<string, unknown> {
  const connect = new URL('/connect', baseUrl).href;
  return {
    manifest_version: '0.3',
    name: 'wilco',
    display_name: 'wilco',
    // Raised when the add-on changes, so installing a new one replaces the old.
    version: '1.3.0',
    description: `Your issues, boards and ideas from wilco at ${baseUrl}.`,
    long_description: `Connects Claude to the wilco at ${baseUrl}. When Claude Desktop starts it for the first time, your browser opens wilco: sign in and click Allow. Nothing to copy.`,
    author: { name: 'wilco' },
    // The wilco mark on its ink tile (scripts/logo.mjs), shown in Claude Desktop's list of add-ons.
    icon: ICON,
    license: 'AGPL-3.0-only',
    homepage: connect,
    server: {
      type: 'node',
      entry_point: ENTRY,
      mcp_config: {
        command: 'node',
        args: [
          `${HERE}/${ENTRY}`,
          new URL('/mcp/oauth', baseUrl).href,
          '--transport',
          'http-only',
          // The name on the consent page and in "Your connections" (mcp-remote registers as "MCP CLI Proxy" otherwise); a file, so no quoted JSON crosses a Windows command line.
          '--static-oauth-client-metadata',
          `@${HERE}/client.json`,
          // After Allow the browser comes to wilco's "Connected", not to mcp-remote's "return to the CLI"; after Deny to its "Not connected" (bridge.mjs).
          '--auth-success-url',
          new URL('/connect/done', baseUrl).href,
        ],
      },
    },
    tools_generated: true,
    // undici 7, which mcp-remote uses, needs 20.18.1.
    compatibility: { platforms: ['darwin', 'win32'], runtimes: { node: '>=20.18.1' } },
  };
}

export type ZipEntry = { name: string; data: Buffer };

// A plain zip (deflate, UTF-8 names, no zip64: a few hundred files of a few MB), with one fixed time so the same files give the same bytes and the same ETag on every start.
export function zip(entries: readonly ZipEntry[]): Buffer {
  const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const file = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(data);
    const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6);
    head.writeUInt16LE(8, 8);
    head.writeUInt16LE(0, 10);
    head.writeUInt16LE(DOS_DATE, 12);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(file.length, 26);
    head.writeUInt16LE(0, 28);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE((3 << 8) | 20, 4); // made on Unix, so the mode below is read
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt16LE(0, 12);
    dir.writeUInt16LE(DOS_DATE, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(packed.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(file.length, 28);
    dir.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    dir.writeUInt32LE(offset, 42);
    parts.push(head, file, packed);
    central.push(dir, file);
    offset += head.length + file.length + packed.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}

// The bridge's files as `mcpb pack` takes them: no links, no .bin, no source maps, no lockfile (npm's hidden one in node_modules either).
function files(dir: string, at = ''): ZipEntry[] {
  return readdirSync(join(dir, at))
    .sort()
    .flatMap((name) => {
      const path = at ? `${at}/${name}` : name;
      const stat = lstatSync(join(dir, path));
      if (
        stat.isSymbolicLink() ||
        name === '.bin' ||
        name === '.package-lock.json' ||
        name.endsWith('.map')
      )
        return [];
      if (stat.isDirectory()) return files(dir, path);
      return [{ name: path, data: readFileSync(join(dir, path)) }];
    });
}

// The .mcpb for this base URL, or null when the bridge is not installed in `dir` (a development run outside the image).
export function buildMcpb(dir: string, baseUrl: string): Buffer | null {
  if (!existsSync(join(dir, PROXY))) return null;
  return zip([
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(mcpbManifest(baseUrl), null, 2)) },
    { name: 'client.json', data: Buffer.from(JSON.stringify({ client_name: 'Claude Desktop' })) },
    { name: 'package.json', data: readFileSync(join(dir, 'package.json')) },
    { name: ENTRY, data: readFileSync(join(dir, ENTRY)) },
    { name: ICON, data: readFileSync(join(dir, ICON)) },
    ...files(dir, 'node_modules'),
  ]);
}

// GET /connect/wilco.mcpb: public, since the file holds only the public address and npm's code (and an Owner of the person's Claude organisation may need it without a wilco account). Made once at start; where sign-in is off or the bridge is not installed it answers the JSON 404 itself, because the web app would otherwise answer this path with its page.
export function mcpbDownload(
  config: Config,
  dir = MCPB_DIR,
): (req: IncomingMessage, res: ServerResponse, next: () => void) => void {
  const bundle = oauthBase(config.baseUrl) ? buildMcpb(dir, config.baseUrl) : null;
  if (oauthBase(config.baseUrl) && !bundle)
    new Logger('Mcpb').warn(`Claude Desktop's add-on is off: ${join(dir, PROXY)} is missing.`);
  const etag = bundle && `"${createHash('sha256').update(bundle).digest('base64url')}"`;
  return (req, res, next) => {
    if (req.url?.split('?')[0] !== MCPB_PATH) return next();
    if (!bundle || !etag || (req.method !== 'GET' && req.method !== 'HEAD'))
      return sendError(res, genericBody(404));
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    // Compared weakly, and against each tag of a list (RFC 9110, 13.1.2).
    const tags = req.headers['if-none-match']
      ?.split(',')
      .map((tag) => tag.trim().replace(/^W\//, ''));
    if (tags?.includes(etag)) {
      res.statusCode = 304;
      res.end();
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="wilco.mcpb"');
    res.setHeader('Content-Length', bundle.length);
    res.end(req.method === 'HEAD' ? undefined : bundle);
  };
}
