import { sniffKind } from './sniff.js';

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(
    parts.map((part) =>
      typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part),
    ),
  );
const ftyp = (brand: string) => bytes([0, 0, 0, 0x18], 'ftyp', brand, [0, 0, 0, 0], 'isommp41');

const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], [0, 0, 0, 13], 'IHDR');
const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10], 'JFIF');
const GIF = bytes('GIF89a', [1, 0, 1, 0]);
const WEBP = bytes('RIFF', [0x24, 0, 0, 0], 'WEBPVP8 ');
const PDF = bytes('%PDF-1.7\n');
const WEBM = bytes([0x1a, 0x45, 0xdf, 0xa3], [0x9f, 0x42, 0x86]);
const ZIP = bytes('PK', [3, 4], [20, 0]);
const CFB = bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const EXE = bytes('MZ', [0x90, 0, 3, 0]);

describe('sniffKind', () => {
  it.each<[string, Buffer, string]>([
    ['pad-after-fix.png', PNG, 'png'],
    ['bay-7-photo.jpg', JPEG, 'jpeg'],
    ['bay-7-photo.JPEG', JPEG, 'jpeg'],
    ['spinner.gif', GIF, 'gif'],
    ['tablet-8in-depot.webp', WEBP, 'webp'],
    ['handover-sheet-riverside.pdf', PDF, 'pdf'],
    ['rotation-riverside.mp4', ftyp('isom'), 'mp4'],
    ['rotation.m4v', ftyp('M4V '), 'mp4'],
    ['rotation-dash.mp4', ftyp('dash'), 'mp4'],
    ['rotation.mov', ftyp('qt  '), 'quicktime'],
    ['rotation.webm', WEBM, 'webm'],
    ['notes.txt', bytes('Bay 7 pad is 4 mm short.\n'), 'text'],
    ['pad-sizes.csv', bytes('bay,size\n7,40\n'), 'csv'],
    ['route.json', bytes('{"bay":7}'), 'json'],
    ['sketch.svg', bytes('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'svg'],
    ['page.html', bytes('<!doctype html><p>Bay 7</p>'), 'html'],
    ['sheets.zip', ZIP, 'zip'],
    ['handover.docx', ZIP, 'office'],
    ['handover.doc', CFB, 'office'],
    ['zażółć.txt', Buffer.from('Zażółć gęślą jaźń'), 'text'],
  ])('takes %s', (name, head, kind) => {
    expect(sniffKind(head, name)).toBe(kind);
  });

  it.each<[string, Buffer]>([
    ['pad.exe', PNG],
    ['pad.jpg', PNG],
    ['pad.png', EXE],
    ['pad.png', bytes('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['tool.jar', ZIP],
    ['run.bat', bytes('echo bay 7')],
    ['run.ps1', bytes('Write-Host bay')],
    ['photo.mp4', ftyp('heic')],
    ['photo.mp4', ftyp('avif')],
    ['empty.txt', Buffer.alloc(0)],
    ['sheets.zip', CFB],
    ['notes.txt', bytes('bay\u00007')],
    ['sizes.csv', bytes([0xc3, 0x28, 0x41])],
    ['README', PNG],
  ])('refuses %s with those bytes', (name, head) => {
    expect(sniffKind(head, name)).toBeNull();
  });

  it('takes a text whose head ends inside a character', () => {
    const text = Buffer.from(`${'a'.repeat(4095)}ż`);
    expect(sniffKind(text.subarray(0, 4096), 'notes.txt')).toBe('text');
  });
});
