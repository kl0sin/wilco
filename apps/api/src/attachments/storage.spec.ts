import { once } from 'node:events';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import {
  BadImage,
  ensureWritable,
  prepareImage,
  receive,
  Stopped,
  writePoster,
} from './storage.js';

const dir = mkdtempSync(join(tmpdir(), 'wilco-storage-'));
let serial = 0;
const file = (bytes: Buffer) => {
  const path = join(dir, `tmp-${++serial}`);
  writeFileSync(path, bytes);
  return path;
};
const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#4a7' } });

// A PNG that claims 8000 × 7500 (60 MP) in its header and holds no picture.
function hugePngHeader(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(8000, 0);
  ihdr.writeUInt32BE(7500, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('prepareImage', () => {
  it('turns a PNG by its EXIF and keeps no EXIF in the original or the view', async () => {
    const tmp = file(await solid(40, 20).png().withMetadata({ orientation: 6 }).toBuffer());
    expect((await sharp(tmp).metadata()).orientation).toBe(6);
    expect(await prepareImage(tmp, 'png')).toEqual({ width: 20, height: 40 });
    for (const path of [tmp, `${tmp}.view`]) {
      const meta = await sharp(path).metadata();
      expect([meta.width, meta.height, meta.exif, meta.orientation]).toEqual([
        20,
        40,
        undefined,
        undefined,
      ]);
    }
    expect(await sharp(`${tmp}.view`).metadata()).toMatchObject({ format: 'webp' });
    expect(await sharp(`${tmp}.thumb`).metadata()).toMatchObject({
      format: 'webp',
      width: 256,
      height: 192,
    });
  });

  it('drops the position a JPEG carries', async () => {
    const tmp = file(
      await solid(32, 32)
        .jpeg()
        .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '52/1 13/1 0/1' } })
        .toBuffer(),
    );
    expect((await sharp(tmp).metadata()).exif).toBeDefined();
    await prepareImage(tmp, 'jpeg');
    const meta = await sharp(tmp).metadata();
    expect([meta.format, meta.exif]).toEqual(['jpeg', undefined]);
    expect((await readFile(tmp)).includes(Buffer.from('GPS'))).toBe(false);
  });

  it('keeps a GIF animated in its view', async () => {
    const frames = await Promise.all(
      ['#4a7', '#a47', '#47a'].map((background) =>
        sharp({ create: { width: 8, height: 8, channels: 3, background } })
          .png()
          .toBuffer(),
      ),
    );
    const tmp = file(
      await sharp(frames, { join: { animated: true } })
        .gif()
        .toBuffer(),
    );
    expect((await sharp(tmp, { animated: true }).metadata()).pages).toBe(3);
    expect(await prepareImage(tmp, 'gif')).toEqual({ width: 8, height: 8 });
    expect((await sharp(`${tmp}.view`, { animated: true }).metadata()).pages).toBe(3);
  });

  it('refuses a truncated JPEG', async () => {
    const whole = await solid(64, 64).jpeg().toBuffer();
    await expect(prepareImage(file(whole.subarray(0, whole.length / 2)), 'jpeg')).rejects.toThrow(
      BadImage,
    );
  });

  it('refuses 60 MP by its header, before decoding', async () => {
    await expect(prepareImage(file(hugePngHeader()), 'png')).rejects.toThrow(BadImage);
  });
});

describe('writePoster', () => {
  // A portrait page: its title in a red band at the top, the rest blue.
  const page = () =>
    sharp({ create: { width: 300, height: 600, channels: 3, background: '#0000ff' } })
      .composite([
        {
          input: { create: { width: 300, height: 120, channels: 3, background: '#ff0000' } },
          top: 0,
          left: 0,
        },
      ])
      .png()
      .toBuffer();
  const topRow = async (path: string) => {
    const { data } = await sharp(path)
      .extract({ left: 0, top: 2, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    return [...data.subarray(0, 3)];
  };

  it("crops a PDF's page from the top, so its tile shows the page's head", async () => {
    const tmp = file(await page());
    await writePoster(tmp, `${tmp}.thumb`, 'pdf');
    expect(await sharp(`${tmp}.thumb`).metadata()).toMatchObject({ width: 256, height: 192 });
    const [red, , blue] = await topRow(`${tmp}.thumb`);
    expect(red).toBeGreaterThan(200);
    expect(blue).toBeLessThan(60);
  });

  it("crops a video's frame about its middle", async () => {
    const tmp = file(await page());
    await writePoster(tmp, `${tmp}.thumb`, 'video');
    const [red, , blue] = await topRow(`${tmp}.thumb`);
    expect(red).toBeLessThan(60);
    expect(blue).toBeGreaterThan(200);
  });
});

describe('ensureWritable', () => {
  it('creates a missing directory, and refuses in one line one it cannot make', () => {
    const fresh = join(dir, 'made', 'here');
    ensureWritable(fresh);
    ensureWritable(fresh);
    const blocked = join(file(Buffer.from('a file, not a directory')), 'attachments');
    expect(() => ensureWritable(blocked)).toThrow(
      'ATTACHMENTS_DIR: must be a directory the API can write',
    );
  });
});

describe('receive', () => {
  const into = () => mkdtempSync(join(dir, 'receive-'));
  const request = () => new IncomingMessage(new Socket());
  // The route reads the body only after its awaits: by then a closed request has emitted all it will.
  const closed = (message: IncomingMessage) => once(message, 'close');

  it('stops at once on a request its client closed before the route read it, and leaves no file', async () => {
    const at = into();
    const gone = request();
    gone.destroy();
    await closed(gone);
    await expect(receive(gone, at, 1000)).rejects.toThrow(Stopped);
    expect(readdirSync(at)).toEqual([]);
  }, 1000);

  it('stops at once on a request whose whole body came before its client closed it', async () => {
    const at = into();
    const whole = request();
    whole.push(Buffer.from('bay,size'));
    whole.push(null);
    whole.complete = true;
    whole.destroy();
    await closed(whole);
    await expect(receive(whole, at, 1000)).rejects.toThrow(Stopped);
    expect(readdirSync(at)).toEqual([]);
  }, 1000);

  it('stores a whole body', async () => {
    const at = into();
    const sent = request();
    const received = receive(sent, at, 1000);
    sent.push(Buffer.from('bay,size\n7,40\n'));
    sent.push(null);
    sent.complete = true;
    const { tmp, size } = await received;
    expect([size, await readFile(tmp, 'utf8')]).toEqual([14, 'bay,size\n7,40\n']);
  });
});
