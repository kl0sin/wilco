import { type AttachmentKind, kindByName } from '@wilco/contracts';

/** How many first bytes the sniff reads. */
export const HEAD_BYTES = 4096;

const MP4_BRANDS = new Set(['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash']);
const TEXTS: readonly AttachmentKind[] = ['text', 'csv', 'json', 'svg', 'html'];

const starts = (head: Buffer, signature: readonly number[], at = 0) =>
  signature.every((byte, index) => head[at + index] === byte);
const ascii = (head: Buffer, from: number, to: number) => head.toString('latin1', from, to);

// Valid UTF-8 without NUL; a head cut inside a character still counts (stream: true keeps the tail).
function utf8Text(head: Buffer): boolean {
  if (head.length === 0 || head.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
    return true;
  } catch {
    return false;
  }
}

/** The kinds the first bytes allow (attachments design, owner's choice 6; the contract's comment on `attachmentKindSchema`). */
function kindsOf(head: Buffer): readonly AttachmentKind[] {
  if (starts(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return ['png'];
  if (starts(head, [0xff, 0xd8, 0xff])) return ['jpeg'];
  if (ascii(head, 0, 6) === 'GIF87a' || ascii(head, 0, 6) === 'GIF89a') return ['gif'];
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return ['webp'];
  if (ascii(head, 0, 5) === '%PDF-') return ['pdf'];
  if (ascii(head, 4, 8) === 'ftyp') {
    const brand = ascii(head, 8, 12);
    if (MP4_BRANDS.has(brand)) return ['mp4'];
    return brand === 'qt  ' ? ['quicktime'] : [];
  }
  if (starts(head, [0x1a, 0x45, 0xdf, 0xa3])) return ['webm'];
  if (starts(head, [0x50, 0x4b, 0x03, 0x04])) return ['zip', 'office'];
  if (starts(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return ['office'];
  return utf8Text(head) ? TEXTS : [];
}

/** The stored kind: the name's, only when the first bytes allow it; null is 415 `kind_not_allowed`. */
export function sniffKind(head: Buffer, name: string): AttachmentKind | null {
  const byName = kindByName(name);
  return byName !== null && kindsOf(head).includes(byName) ? byName : null;
}
