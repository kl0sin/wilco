import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { createDeflate, deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { textPdf } from '../../test/support/attachments.js';
import { childFlags, readPdf } from './pdf.js';

const dir = mkdtempSync(join(tmpdir(), 'wilco-pdf-'));
const file = (name: string, bytes: Buffer) => {
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return path;
};

// `size` bytes of `byte`, Flate-compressed as a stream, so the test itself never holds them.
const deflated = (size: number, byte: number) => {
  const chunk = Buffer.alloc(1 << 24, byte);
  function* chunks() {
    for (let left = size; left > 0; left -= chunk.length) yield chunk.subarray(0, left);
  }
  return buffer(Readable.from(chunks()).pipe(createDeflate()));
};

// One Letter page drawing `content`, with a `side` × `side` RGB picture `image` as /Im (both already Flate); the xref counts bytes, so streams may be binary.
const onePage = (content: Buffer, image: Buffer, side = 18000) => {
  const stream = (dict: string, bytes: Buffer) => [
    Buffer.from(`<< ${dict} /Length ${bytes.length} >>\nstream\n`, 'latin1'),
    bytes,
    Buffer.from('\nendstream', 'latin1'),
  ];
  const objects = [
    [Buffer.from('<< /Type /Catalog /Pages 2 0 R >>')],
    [Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')],
    [
      Buffer.from(
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im 5 0 R >> >> /Contents 4 0 R >>',
      ),
    ],
    stream('/Filter /FlateDecode', content),
    stream(
      `/Type /XObject /Subtype /Image /Width ${side} /Height ${side} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`,
      image,
    ),
  ];
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n')];
  let at = parts[0]!.length;
  const offsets = objects.map((object, i) => {
    const start = at;
    for (const part of [Buffer.from(`${i + 1} 0 obj\n`), ...object, Buffer.from('\nendobj\n')]) {
      parts.push(part);
      at += part.length;
    }
    return start;
  });
  parts.push(
    Buffer.from(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`,
    ),
  );
  return Buffer.concat(parts);
};

describe('readPdf', () => {
  // pdf.ts kills a read after 15 s. In the whole api suite at a load near 20 the first read took longer (2026-12-22): that clock measures the machine, so these tests hold it. A read takes what the machine needs, inside the test's own ceiling, and only the child ends it before. After each test what is still due runs, so a child still reading is killed, not left behind.
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('reads the text of the first three pages and draws page one 1024 px wide', async () => {
    const read = await readPdf(
      file('four', textPdf(['Route import spec', 'Depot codes', 'Bay sizes', 'Never read'])),
    );
    expect(read?.text).toBe('Route import spec\n\nDepot codes\n\nBay sizes');
    expect(read?.more).toBe(true);
    const picture = await sharp(read?.png ?? Buffer.alloc(0)).metadata();
    expect([picture.format, picture.width, picture.height]).toEqual(['png', 1024, 1325]);
  }, 30_000);

  it('says there is no more after the last page', async () => {
    expect((await readPdf(file('one', textPdf(['Only page']))))?.more).toBe(false);
  }, 30_000);

  it('answers null for a file pdf.js cannot read, and the next read still works', async () => {
    expect(await readPdf(file('broken', Buffer.from('%PDF-1.4\nnot a pdf at all\n')))).toBeNull();
    expect((await readPdf(file('after', textPdf(['Still here']))))?.text).toBe('Still here');
  }, 30_000);

  // Review of MCP gaps 2: a 1 MB PDF inflating to a gigabyte grew the API process to 5 GB and kept it; the read now ends at its memory cap, in a process of its own.
  it('ends a read that inflates to a gigabyte at its memory cap, and the memory never reaches this process', async () => {
    const bombs = [
      // An 18000 × 18000 RGB picture of zeros, drawn over page one.
      file(
        'picture',
        onePage(deflateSync('q 612 0 0 792 0 0 cm /Im Do Q'), await deflated(18000 * 18000 * 3, 0)),
      ),
      // A page whose content inflates to a gigabyte of spaces, read for its text; its picture is never drawn.
      file('content', onePage(await deflated(1e9, 0x20), deflateSync(Buffer.alloc(3)))),
    ];
    const before = process.memoryUsage.rss();
    // The clock is held: only the child's memory cap ends these reads.
    for (const bomb of [...bombs, ...bombs]) expect(await readPdf(bomb)).toBeNull();
    expect(process.memoryUsage.rss() - before).toBeLessThan(200e6);
  }, 120_000);

  // The child's message is megabytes: it must arrive whole while this process is too busy to drain the pipe.
  it('hands over a large page whole while this process is busy', async () => {
    const draw = deflateSync('q 612 0 0 792 0 0 cm /Im Do Q');
    const path = file('noise', onePage(draw, deflateSync(randomBytes(3 * 1024 ** 2)), 1024));
    const read = readPdf(path);
    // The child is forked on the read's turn, a microtask away.
    await new Promise((started) => setImmediate(started));
    for (const until = Date.now() + 2_500; Date.now() < until;);
    expect((await read)?.png?.length).toBeGreaterThan(1e6);
  }, 30_000);

  // The child runs under Node's permission model: it reads its own code, pdf.js and the one file, and no other path (another attachment, the app's settings, /etc).
  it('runs the child where it may read the PDF it was given and nothing else', () => {
    const path = file('mine', textPdf(['Mine']));
    const other = file('other', textPdf(['Not mine']));
    const reads = (target: string) =>
      spawnSync(
        process.execPath,
        [...childFlags(path), '-e', `require('node:fs').readFileSync(${JSON.stringify(target)})`],
        { encoding: 'utf8', env: {} },
      );
    expect(
      [path, other, '/etc/hosts'].map((target) => {
        const run = reads(target);
        return run.status === 0 ? 'read' : /ERR_ACCESS_DENIED/.exec(run.stderr)?.[0];
      }),
    ).toEqual(['read', 'ERR_ACCESS_DENIED', 'ERR_ACCESS_DENIED']);
  });

  // Review of MCP gaps 2: one token queued PDFs faster than they drained, and every PDF read on the server waited behind them.
  it('answers null at once past four reads in line, and reads the four', async () => {
    const path = file('line', textPdf(['In line']));
    const done: number[] = [];
    const reads = await Promise.all(
      Array.from({ length: 7 }, (_, i) =>
        readPdf(path).then((read) => {
          done.push(i);
          return read?.text ?? null;
        }),
      ),
    );
    expect(reads).toEqual(['In line', 'In line', 'In line', 'In line', null, null, null]);
    expect(done.slice(0, 3)).toEqual([4, 5, 6]);
  }, 60_000);
});
