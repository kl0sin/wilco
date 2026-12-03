import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import { TEST_ORIGIN } from './env.js';
import type { Person } from './http.js';

const solid = (background: string) =>
  sharp({ create: { width: 64, height: 48, channels: 3, background } });
const latin = (text: string) => Buffer.from(text, 'latin1');

/** Invented files, one per kind, made here: sharp for the pictures, written headers for the rest. */
export async function fixtures() {
  const frames = await Promise.all(
    ['#4a7', '#a47'].map((background) => solid(background).png().toBuffer()),
  );
  const ftyp = (brand: string) =>
    Buffer.concat([Buffer.from([0, 0, 0, 0x18]), latin(`ftyp${brand}`), Buffer.alloc(2000, 7)]);
  return {
    png: await solid('#4a7').png().toBuffer(),
    jpeg: await solid('#47a').jpeg().toBuffer(),
    gif: await sharp(frames, { join: { animated: true } })
      .gif()
      .toBuffer(),
    webp: await solid('#a74').webp().toBuffer(),
    pdf: latin('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n'),
    mp4: ftyp('isom'),
    webm: Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(500, 1)]),
    quicktime: ftyp('qt  '),
    text: Buffer.from('Bay 7 pad is 4 mm short.\n'),
    csv: Buffer.from('bay,size\n7,40\n'),
    json: Buffer.from('{"bay":7}'),
    zip: Buffer.concat([latin('PK'), Buffer.from([3, 4, 20, 0]), Buffer.alloc(100)]),
    svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    html: Buffer.from('<!doctype html><script>alert(1)</script>'),
  };
}

/** A real PDF that pdf.js reads: one Letter page per line of `pages`, each the line in Helvetica. */
export function textPdf(pages: readonly string[]): Buffer {
  const font = 3 + pages.length * 2;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    ...pages.flatMap((line, i) => {
      const stream = `BT /F1 24 Tf 72 720 Td (${line}) Tj ET`;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${4 + i * 2} 0 R >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      ];
    }),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return latin(body);
}

/** `POST /issues/:key/attachments` as the person, the bytes as the body, unchecked: the test reads the answer. */
export function upload(
  app: INestApplication,
  who: Person,
  key: string,
  name: string,
  bytes: Buffer,
  { id, held, type = 'application/octet-stream' }: { id?: string; held?: true; type?: string } = {},
): request.Test {
  const query = new URLSearchParams({
    name,
    ...(id ? { id } : {}),
    ...(held ? { held: 'true' } : {}),
  });
  return request(app.getHttpServer())
    .post(`/api/v1/issues/${key}/attachments?${query}`)
    .set('Cookie', who.cookie)
    .set('Origin', TEST_ORIGIN)
    .set('Content-Type', type)
    .send(bytes);
}

/** A file route as the person, the body as bytes. */
export function fetchFile(app: INestApplication, who: Person, path: string): request.Test {
  return request(app.getHttpServer())
    .get(`/api/v1${path}`)
    .set('Cookie', who.cookie)
    .buffer(true)
    .parse((response, done) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => done(null, Buffer.concat(chunks)));
    });
}
