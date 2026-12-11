// The logo's files, drawn from one place (logo direction D, "Exchange", 2026-12-07, with its lockup study): the favicon with its dark variant and its favicon.ico, the touch and manifest icons, the README's mark and lockups, and the icons of Claude Desktop's add-on and the Claude Code plugins. Run `node scripts/logo.mjs` after changing the mark (apps/web/src/app/ui/atoms/mark.ts holds the same path; scripts/logo.test.mjs keeps them equal) and commit what it writes. The PNGs come from sharp, which apps/api already depends on.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** The mark on the 24 grid: two half discs of radius 6, overlapping by 3, 2.5 apart. Its ink: x 1.5 to 22.5, y 4.75 to 19.25. */
export const MARK = 'M1.5 10.75a6 6 0 0 1 12 0zM10.5 13.25a6 6 0 0 0 12 0z';
const INK = { x: 1.5, y: 4.75, w: 21, h: 14.5 };

/** The lockup, in em of the word (tokens.css --lockup-mark, --lockup-gap; the mark's centre on the x-height's middle, 0.3 em up). */
export const LOCKUP = { mark: 6 / 7, gap: 0.226, centre: 0.3 };

// "wilco" in Big Shoulders 800, shaped and turned into paths (the app's own font files, fontTools and HarfBuzz), so no font is needed to draw them: 100 units to the em, the baseline at y 0. Their ink: the word x 1.2 to 213, y -80 to 0.95.
const WORD = {
  d: 'M9.1 0 1.2 -60H15.4L17.9 -29.85L18.95 -10.25H22.95L23.4 -29.85L26.2 -59.95H49.6L52.35 -29.85L52.95 -10.25H56.65L57.7 -29.85L60.4 -60H74.55L66.45 0H42.75L40.9 -23.35L40 -49.7H35.8L34.9 -23.35L33.2 0ZM80.4 -69.2V-80H94.7V-69.2ZM80.65 0V-60H94.5V0ZM104.15 0V-80H118.05V0ZM150.65 -37.25Q150.7 -38.35 150.73 -39.95Q150.75 -41.55 150.73 -43.15Q150.7 -44.75 150.65 -45.8Q150.5 -48.25 149.38 -49.4Q148.25 -50.55 144.9 -50.55Q141.75 -50.55 140.48 -49.45Q139.2 -48.35 139.1 -45.8Q138.95 -41.3 138.88 -37.4Q138.8 -33.5 138.8 -29.85Q138.8 -26.2 138.88 -22.48Q138.95 -18.75 139.1 -14.55Q139.2 -11.85 140.55 -10.65Q141.9 -9.45 145.1 -9.45Q148.3 -9.45 149.4 -10.73Q150.5 -12 150.65 -14.65Q150.75 -16.25 150.75 -18.15Q150.75 -20.05 150.65 -22.95H164.45Q164.6 -22.15 164.62 -19.98Q164.65 -17.8 164.55 -16.1Q164.15 -7 159.6 -3.02Q155.05 0.95 145.1 0.95Q134.55 0.95 130.03 -3.1Q125.5 -7.15 124.95 -16.1Q124.8 -18.6 124.75 -22.43Q124.7 -26.25 124.7 -30.4Q124.7 -34.55 124.78 -38.1Q124.85 -41.65 124.95 -43.7Q125.6 -53 130.25 -56.98Q134.9 -60.95 144.9 -60.95Q155 -60.95 159.57 -57.08Q164.15 -53.2 164.55 -44.25Q164.65 -42.55 164.62 -40.23Q164.6 -37.9 164.45 -37.25ZM192.3 0.95Q185 0.95 180.62 -0.95Q176.25 -2.85 174.2 -7.08Q172.15 -11.3 171.75 -18.2Q171.65 -20.3 171.6 -23.4Q171.55 -26.5 171.55 -29.98Q171.55 -33.45 171.6 -36.6Q171.65 -39.75 171.75 -41.85Q172.2 -48.85 174.28 -53.05Q176.35 -57.25 180.68 -59.1Q185 -60.95 192.3 -60.95Q199.7 -60.95 204.03 -59Q208.35 -57.05 210.4 -52.85Q212.45 -48.65 212.75 -41.85Q212.85 -39.8 212.93 -36.62Q213 -33.45 213 -30Q213 -26.55 212.93 -23.45Q212.85 -20.35 212.75 -18.2Q212.4 -11.3 210.35 -7.08Q208.3 -2.85 203.98 -0.95Q199.65 0.95 192.3 0.95ZM192.3 -9.45Q195.8 -9.45 197.25 -10.83Q198.7 -12.2 198.75 -14.75Q198.9 -19.15 198.98 -22.98Q199.05 -26.8 199.05 -30.38Q199.05 -33.95 198.98 -37.62Q198.9 -41.3 198.75 -45.35Q198.7 -47.9 197.25 -49.23Q195.8 -50.55 192.3 -50.55Q188.9 -50.55 187.35 -49.12Q185.8 -47.7 185.7 -45.35Q185.55 -42.05 185.5 -38.4Q185.45 -34.75 185.45 -30.83Q185.45 -26.9 185.53 -22.85Q185.6 -18.8 185.7 -14.75Q185.85 -12.15 187.38 -10.8Q188.9 -9.45 192.3 -9.45Z',
  left: 1.2,
  right: 213,
  top: -80,
};
const COLOUR = {
  ink: '#0e1428',
  onInk: '#f4f6fa',
  darkInk: '#eaeef8',
  canvas: '#f6f7fa',
  text2: '#3a4359',
};

const ROOT = new URL('..', import.meta.url).pathname;
const svg = (w, h, viewBox, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox}">${body}</svg>\n`;
/** The mark at k of a 24 square, centred on it. */
const glyph = (k, attrs) =>
  `<path transform="translate(12 12) scale(${k}) translate(-12 -12)" d="${MARK}" ${attrs}/>`;
/** In ink, light under a dark colour scheme (the viewer's, not the app's theme). */
const scheme = (light, dark) =>
  `<style>.t{fill:${light[0]}}.g{fill:${light[1]}}@media (prefers-color-scheme: dark){.t{fill:${dark[0]}}.g{fill:${dark[1]}}}</style>`;

/** The lockup on its baseline (y 0), 100 units to the em, in one colour: the mark's ink from x 0, the word after the gap. */
export function lockup(fill) {
  const s = (LOCKUP.mark * 100) / INK.w;
  const centre = -LOCKUP.centre * 100;
  const wordX = (LOCKUP.mark + LOCKUP.gap) * 100 - WORD.left;
  const body = `<g fill="${fill}"><path transform="translate(${-INK.x * s} ${centre - 12 * s}) scale(${s})" d="${MARK}"/><path transform="translate(${wordX} 0)" d="${WORD.d}"/></g>`;
  return { body, width: wordX + WORD.right, top: WORD.top, height: 1 - WORD.top };
}

const { ink, onInk, darkInk } = COLOUR;
const round = (n) => Math.round(n * 100) / 100;

const tile = (size, k, rx) =>
  svg(
    size,
    size,
    '0 0 24 24',
    `<rect width="24" height="24" rx="${rx}" fill="${ink}"/>${glyph(k, `fill="${onInk}"`)}`,
  );

const lockupFile = (fill) => {
  const l = lockup(fill);
  return svg(
    round(l.width),
    round(l.height),
    `0 ${l.top} ${round(l.width)} ${round(l.height)}`,
    l.body,
  );
};

export const text = {
  'apps/web/public/favicon.svg': svg(
    24,
    24,
    '0 0 24 24',
    `${scheme([ink, onInk], [darkInk, ink])}<rect class="t" width="24" height="24" rx="5.5"/>${glyph(0.86, 'class="g"')}`,
  ),
  'docs/readme/mark.svg': svg(
    84,
    58,
    `${INK.x} ${INK.y} ${INK.w} ${INK.h}`,
    `${scheme([ink, ink], [darkInk, darkInk])}<path class="t" d="${MARK}"/>`,
  ),
  'docs/readme/lockup-light.svg': lockupFile(ink),
  'docs/readme/lockup-dark.svg': lockupFile(darkInk),
};
// Rounded tiles where the system shows the picture as it is; full squares where it cuts its own shape (iOS's touch icon, a maskable icon, whose safe zone is the middle 80 %).
export const png = {
  'apps/web/public/apple-touch-icon.png': tile(180, 0.66, 0),
  'apps/web/public/icon-192.png': tile(192, 0.7, 5.5),
  'apps/web/public/icon-512.png': tile(512, 0.7, 5.5),
  'apps/web/public/icon-maskable-512.png': tile(512, 0.6, 0),
  'apps/api/mcpb/icon.png': tile(512, 0.7, 5.5),
  'plugins/claude-code/icon.png': tile(512, 0.7, 5.5),
  'plugins/claude-code-token/icon.png': tile(512, 0.7, 5.5),
};
/** favicon.ico, which fetchers of a site's icon ask for whatever the page links: the favicon's light tile as PNGs at these sizes, in an ICO container. */
export const ico = { 'apps/web/public/favicon.ico': [16, 32, 48] };

/** An ICO file holding PNG images: a 6-byte header, a 16-byte entry per image (its size, 0 meaning 256; one plane, 32 bits; the image's length and offset), then the images. */
function icoFile(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, at) => {
    const entry = 6 + 16 * at;
    head.writeUInt8(size % 256, entry);
    head.writeUInt8(size % 256, entry + 1);
    head.writeUInt16LE(1, entry + 4);
    head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(data.length, entry + 8);
    head.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((image) => image.data)]);
}

if (import.meta.main) {
  const sharp = createRequire(`${ROOT}apps/api/package.json`)('sharp');
  for (const [path, body] of Object.entries(text)) writeFileSync(ROOT + path, body);
  for (const [path, body] of Object.entries(png))
    await sharp(Buffer.from(body))
      .png({ compressionLevel: 9 })
      .toFile(ROOT + path);
  for (const [path, sizes] of Object.entries(ico)) {
    const images = [];
    for (const size of sizes)
      images.push({
        size,
        data: await sharp(Buffer.from(tile(size, 0.86, 5.5)))
          .png({ compressionLevel: 9 })
          .toBuffer(),
      });
    writeFileSync(ROOT + path, icoFile(images));
  }
}
