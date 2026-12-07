import { createHash, randomUUID } from 'node:crypto';
import { accessSync, constants, createReadStream, createWriteStream, mkdirSync } from 'node:fs';
import { open, rename, statfs, unlink } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { join } from 'node:path';
import type { AttachmentKind } from '@wilco/contracts';
import sharp, { type Sharp } from 'sharp';
import { ConfigError } from '../config/config.js';
import { HEAD_BYTES } from './sniff.js';

// The files of attachments (design, "What is stored"): an upload in progress as `tmp-<uuid>`, the original as `<id>`, an image's re-encoded copy as `<id>.view` and every thumbnail as `<id>.thumb`. Never the client's name.

/** The most pixels an image may have over all its frames, and the most frames (design, "Routes"): read from its header before anything is decoded. */
export const MAX_PIXELS = 50_000_000;
export const MAX_FRAMES = 200;
const VIEW_MAX = 2560;
const THUMB = { width: 256, height: 192 };

export class TooLarge extends Error {
  override name = 'TooLarge';
}
export class Stopped extends Error {
  override name = 'Stopped';
}
export class BadImage extends Error {
  override name = 'BadImage';
}

/** Creates the directory when missing; one line, and no start, only when it cannot be written. */
export function ensureWritable(dir: string): void {
  try {
    mkdirSync(dir, { recursive: true });
    accessSync(dir, constants.W_OK);
  } catch {
    throw new ConfigError('ATTACHMENTS_DIR: must be a directory the API can write');
  }
}

/** Whether `bytes` more fit on the disk of `dir` and still leave `floor` bytes free for everyone else on it (the database, the logs). */
export async function roomFor(dir: string, bytes: number, floor: number): Promise<boolean> {
  const { bavail, bsize } = await statfs(dir);
  return bavail * bsize - bytes >= floor;
}

export const tmpPath = (dir: string) => join(dir, `tmp-${randomUUID()}`);

/** Removes a file; a file already gone is fine. */
export async function unlinkQuiet(path: string): Promise<void> {
  await unlink(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

/** Every file of a stored attachment or of an upload in progress. */
export async function removeAll(base: string): Promise<void> {
  await Promise.all(['', '.view', '.thumb'].map((suffix) => unlinkQuiet(`${base}${suffix}`)));
}

export type Received = { tmp: string; size: number };

/** Streams a request's body to `tmp-<uuid>` in `dir` while counting, never holding it whole. Past `max` bytes it stops reading, removes the file and rejects with TooLarge (the caller answers 413 and drops the connection); a request closed before its end, also one closed before this was called (its client went away during the route's checks), removes the file and rejects with Stopped. */
export function receive(request: Readable, dir: string, max: number): Promise<Received> {
  // A closed request emits nothing more: listening to it would wait for good.
  if (request.destroyed) return Promise.reject(new Stopped());
  const tmp = tmpPath(dir);
  const out = createWriteStream(tmp, { flags: 'wx' });
  let size = 0;
  return new Promise<Received>((resolve, reject) => {
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      request.off('data', onData).off('end', onEnd).off('close', onClose);
      // Removed once the file is closed, so an open still under way cannot make it again after the removal.
      const remove = () => void unlinkQuiet(tmp).finally(() => reject(error));
      if (out.closed) remove();
      else out.once('close', remove).destroy();
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) return fail(new TooLarge());
      if (!out.write(chunk)) {
        request.pause();
        out.once('drain', () => request.resume());
      }
    };
    const onEnd = () => {
      request.off('close', onClose);
      out.end(() => {
        settled = true;
        resolve({ tmp, size });
      });
    };
    // Before its end (`onEnd` stops listening): whatever the body held is not coming.
    const onClose = () => fail(new Stopped());
    out.on('error', fail);
    request.on('data', onData).on('end', onEnd).on('close', onClose);
  });
}

/** At most `length` first bytes of a file, never the whole of a large one: the sniff's head, MCP's text. */
export async function readHead(path: string, length = HEAD_BYTES): Promise<Buffer> {
  const file = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await file.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

export async function sha256Of(path: string): Promise<Buffer> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest();
}

// One image at a time through sharp (design, "Routes"): a 25 MB image can decode to a great deal of memory.
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => undefined);
  return run;
}

const input = (path: string, animated: boolean) =>
  sharp(path, { animated, limitInputPixels: MAX_PIXELS, failOn: 'warning' });

/** An image's checks and files (design, "Routes" and owner's choice 7): its header read first (too many pixels or frames, or anything sharp cannot read, is BadImage); a JPEG, PNG or WebP original rewritten in place at full size, turned by its EXIF and without any metadata; then `<tmp>.view` (WebP, turned, at most 2560 px, animation kept) and `<tmp>.thumb` (WebP, 256 × 192, cover). Answers the stored original's size in pixels (one frame of an animation), so a reader reserves its box before it loads. */
export function prepareImage(
  tmp: string,
  kind: AttachmentKind,
): Promise<{ width: number; height: number }> {
  return oneAtATime(async () => {
    try {
      const meta = await sharp(tmp, { animated: true, limitInputPixels: false }).metadata();
      const frames = meta.pages ?? 1;
      const frameHeight = meta.pageHeight ?? meta.height;
      if (frames > MAX_FRAMES || meta.width * frameHeight * frames > MAX_PIXELS)
        throw new BadImage();
      const animated = frames > 1;
      const turned = (image: Sharp) => (animated ? image : image.rotate());
      if (kind === 'jpeg' || kind === 'png' || kind === 'webp') {
        const rewritten = `${tmp}.clean`;
        const image = turned(input(tmp, animated));
        await (
          kind === 'jpeg'
            ? image.jpeg({ quality: 92 })
            : kind === 'png'
              ? image.png()
              : image.webp({ quality: 92 })
        ).toFile(rewritten);
        await rename(rewritten, tmp);
      }
      await turned(input(tmp, animated))
        .resize(VIEW_MAX, VIEW_MAX, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toFile(`${tmp}.view`);
      await thumbnail(input(tmp, false).rotate(), `${tmp}.thumb`);
      // Read from the file as stored, one frame: a rewritten original is already turned; a GIF is never turned and carries no EXIF.
      const stored = await sharp(tmp).metadata();
      return { width: stored.width, height: stored.height };
    } catch (error) {
      await Promise.all([`${tmp}.clean`, `${tmp}.view`, `${tmp}.thumb`].map(unlinkQuiet));
      throw error instanceof BadImage ? error : new BadImage(String(error));
    }
  });
}

/** The strip's tile, cut from the middle unless told `top`. */
const thumbnail = (image: Sharp, out: string, position: 'centre' | 'top' = 'centre') =>
  image
    .resize(THUMB.width, THUMB.height, { fit: 'cover', position })
    .webp({ quality: 80 })
    .toFile(out);

/** A PDF's or video's poster from the uploader's browser (a PNG or JPEG), re-encoded into `<out>`; BadImage when sharp cannot read it. A PDF's page is cut from the top, where its title is (a portrait page's middle is body text); a video's frame from its middle. */
export function writePoster(path: string, out: string, look: 'pdf' | 'video'): Promise<void> {
  return oneAtATime(async () => {
    try {
      await thumbnail(input(path, false), out, look === 'pdf' ? 'top' : 'centre');
    } catch (error) {
      await unlinkQuiet(out);
      throw new BadImage(String(error));
    }
  });
}

/** An image for MCP, at most `width` wide, as PNG. */
export function scaled(path: string, width: number): Promise<Buffer> {
  return oneAtATime(() =>
    input(path, false).resize({ width, withoutEnlargement: true }).png().toBuffer(),
  );
}

/** Moves an upload's files to its id: the original, and for an image its view and thumbnail. */
export async function place(tmp: string, base: string, image: boolean): Promise<void> {
  await rename(tmp, base);
  if (image) {
    await rename(`${tmp}.view`, `${base}.view`);
    await rename(`${tmp}.thumb`, `${base}.thumb`);
  }
}
