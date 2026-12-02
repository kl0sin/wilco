import type { Attachment, AttachmentList } from '@wilco/contracts';
import { MAKE_XHR } from './attachments.store';

/** For specs and the styleguide only: invented files of DSP-221 (the prototype's seven, newest first) and an upload request that answers when told. */

export const ANNA = { id: '019ad2c0-0000-7000-8000-00000000a001', name: 'Anna K.', image: null };
export const TOM = { id: '019ad2c0-0000-7000-8000-00000000a002', name: 'Tom R.', image: null };
export const JAN = { id: '019ad2c0-0000-7000-8000-00000000a003', name: 'Jan S.', image: null };
export const PIOTR = { id: '019ad2c0-0000-7000-8000-00000000a004', name: 'Piotr', image: null };
export const MAJA = { id: '019ad2c0-0000-7000-8000-00000000a005', name: 'Maja W.', image: null };
export const TOM_COMMENT = '019ad2c0-0000-7000-8000-00000000c001';
export const MAJA_COMMENT = '019ad2c0-0000-7000-8000-00000000c002';

const id = (n: number) => `019ad2c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const file = (
  n: number,
  name: string,
  kind: Attachment['kind'],
  look: Attachment['look'],
  size: number,
  uploader: Attachment['uploader'],
  addedAt: string,
  more: Partial<Attachment> = {},
): Attachment => ({
  id: id(n),
  issueKey: 'DSP-221',
  name,
  kind,
  look,
  size,
  thumb: look === 'image',
  inDescription: false,
  commentId: null,
  uploader,
  addedAt,
  mayDelete: uploader.id === ANNA.id,
  held: false,
  ...more,
});

export const PAD_AFTER_FIX = file(
  1,
  'pad-after-fix.png',
  'png',
  'image',
  655_000,
  ANNA,
  '2026-12-01T09:36:00.000Z',
);
export const ROTATION = file(
  2,
  'rotation-riverside.mp4',
  'mp4',
  'video',
  5_033_000,
  TOM,
  '2026-11-30T15:12:00.000Z',
  { commentId: TOM_COMMENT, thumb: true },
);
export const SIGNATURE = file(
  3,
  'signature-trace.zip',
  'zip',
  'file',
  839_000,
  JAN,
  '2026-11-29T13:10:00.000Z',
);
export const PAD_SIZES = file(
  4,
  'pad-sizes.csv',
  'csv',
  'file',
  4_100,
  PIOTR,
  '2026-11-29T10:20:00.000Z',
);
export const TABLET = file(
  5,
  'tablet-8in-depot.jpg',
  'jpeg',
  'image',
  2_410_000,
  MAJA,
  '2026-11-28T10:04:00.000Z',
);
export const HANDOVER = file(
  6,
  'handover-sheet-riverside.pdf',
  'pdf',
  'pdf',
  317_000,
  MAJA,
  '2026-11-28T10:02:00.000Z',
  { commentId: MAJA_COMMENT, thumb: true },
);
export const PAD_OFF_CENTRE = file(
  7,
  'pad-off-centre.png',
  'png',
  'image',
  1_150_000,
  MAJA,
  '2026-11-28T10:01:00.000Z',
  { inDescription: true },
);

export const DSP_221_FILES: readonly Attachment[] = [
  PAD_AFTER_FIX,
  ROTATION,
  SIGNATURE,
  PAD_SIZES,
  TABLET,
  HANDOVER,
  PAD_OFF_CENTRE,
];
export const MB = 1024 * 1024;
export const fileList = (
  items: readonly Attachment[] = DSP_221_FILES,
  maxBytes = 25 * MB,
): AttachmentList => ({
  items: [...items],
  maxBytes,
});
/** The description of DSP-221, its own picture linked in its text. */
export const DSP_221_DESCRIPTION = `On the 8-inch tablets the line appears a finger's width to the left of the pen. The large tablets are fine.\n\n![pad-off-centre.png](/api/v1/attachments/${PAD_OFF_CENTRE.id})\n\nThe pad read the window's size before the keyboard closed; it now measures its own box.`;

/** An upload's request, answered by the spec: `progress(0.5)`, then `answer(201, body)`, or `abort()` by the product. */
export class FakeXhr {
  static made: FakeXhr[] = [];
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown = null;
  status = 0;
  responseText = '';
  aborted = false;
  readonly upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;

  constructor() {
    FakeXhr.made.push(this);
  }
  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }
  send(body: unknown): void {
    this.body = body;
  }
  abort(): void {
    this.aborted = true;
    this.onabort?.();
  }
  progress(part: number): void {
    this.upload.onprogress?.({
      lengthComputable: true,
      loaded: part * 100,
      total: 100,
    } as ProgressEvent);
  }
  answer(status: number, body: unknown): void {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.onload?.();
  }
  /** The query the upload was sent with. */
  query(): Record<string, string> {
    return Object.fromEntries(new URL(this.url, 'http://wilco.test').searchParams);
  }
}

/** The fake as the store's `MAKE_XHR`, its list emptied: read the requests from `FakeXhr.made`. */
export function provideFakeXhr() {
  FakeXhr.made = [];
  return { provide: MAKE_XHR, useValue: () => new FakeXhr() as unknown as XMLHttpRequest };
}

/** The stored answer for an upload the spec saw. */
export const stored = (xhr: FakeXhr, more: Partial<Attachment> = {}): Attachment => {
  const query = xhr.query();
  const name = query['name'] ?? 'file';
  const image = /\.(png|jpe?g|gif|webp)$/i.test(name);
  return {
    ...PAD_AFTER_FIX,
    id: query['id'] ?? id(99),
    name,
    kind: image ? 'png' : 'csv',
    look: image ? 'image' : 'file',
    addedAt: '2026-12-02T11:38:00.000Z',
    mayDelete: true,
    held: query['held'] === 'true',
    ...more,
  };
};
