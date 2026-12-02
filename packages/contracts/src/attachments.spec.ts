import { describe, expect, it } from 'vitest';
import {
  ATTACHMENTS_PER_COMMENT,
  ATTACHMENT_ACCEPT,
  attachmentIdOf,
  attachmentIdsIn,
  attachmentLink,
  attachmentListSchema,
  attachmentNameSchema,
  attachmentRemovedSchema,
  attachmentSchema,
  createCommentSchema,
  escapeLabel,
  historyChangeSchema,
  kindByName,
  lookOf,
  restoreAttachmentSchema,
  sizeWords,
  uploadQuery,
} from './index.js';

const ID = '019ad2c0-0000-7000-8000-0000000000a1';
const OTHER = '019ad2c0-0000-7000-8000-0000000000a2';
const V4 = '3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b';
const ANNA = { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null };

const attachment = {
  id: ID,
  issueKey: 'DSP-221',
  name: 'pad-after-fix.png',
  kind: 'png',
  look: 'image',
  size: 655_000,
  thumb: true,
  inDescription: false,
  commentId: null,
  uploader: ANNA,
  addedAt: '2026-12-02T09:36:00.000000Z',
  mayDelete: true,
  held: false,
} as const;

describe('kinds', () => {
  it('draws images, PDFs and videos as pictures and everything else as a file', () => {
    expect(lookOf('jpeg')).toBe('image');
    expect(lookOf('pdf')).toBe('pdf');
    expect(lookOf('quicktime')).toBe('video');
    expect(lookOf('csv')).toBe('file');
    expect(lookOf('svg')).toBe('file');
    expect(lookOf('html')).toBe('file');
  });

  it('checks a name before sending, by its last extension, in any case', () => {
    expect(kindByName('bay-7-photo.JPG')).toBe('jpeg');
    expect(kindByName('rotation-riverside.mov')).toBe('quicktime');
    expect(kindByName('report.final.xlsx')).toBe('office');
    expect(kindByName('setup-tablet.exe')).toBeNull();
    expect(kindByName('Makefile')).toBeNull();
    expect(kindByName('photo.heic')).toBeNull();
    expect(ATTACHMENT_ACCEPT.split(',')).toContain('.png');
  });
});

describe('attachmentNameSchema', () => {
  it('trims a name and refuses a path, a control character and an empty one', () => {
    expect(attachmentNameSchema.parse('  pad-sizes.csv ')).toBe('pad-sizes.csv');
    expect(attachmentNameSchema.safeParse('../etc/passwd').success).toBe(false);
    expect(attachmentNameSchema.safeParse('a\\b.png').success).toBe(false);
    expect(attachmentNameSchema.safeParse('a\nb.png').success).toBe(false);
    expect(attachmentNameSchema.safeParse('   ').success).toBe(false);
    expect(attachmentNameSchema.safeParse('x'.repeat(256)).success).toBe(false);
  });
});

describe('the attachment as read', () => {
  it('parses an attachment and a list with its limit', () => {
    expect(attachmentSchema.parse(attachment)).toEqual(attachment);
    expect(attachmentListSchema.parse({ items: [attachment], maxBytes: 26_214_400 }).maxBytes).toBe(
      26_214_400,
    );
  });

  it('refuses an empty file and an unknown kind', () => {
    expect(attachmentSchema.safeParse({ ...attachment, size: 0 }).success).toBe(false);
    expect(attachmentSchema.safeParse({ ...attachment, kind: 'exe' }).success).toBe(false);
  });
});

describe('commands', () => {
  it('takes a name and an optional held flag on upload, nothing else', () => {
    expect(uploadQuery.parse({ name: 'pad.png' })).toEqual({ name: 'pad.png' });
    expect(uploadQuery.parse({ name: 'pad.png', held: 'true' }).held).toBe('true');
    expect(uploadQuery.safeParse({ name: 'pad.png', held: 'false' }).success).toBe(false);
    expect(uploadQuery.safeParse({ name: 'pad.png', type: 'image/png' }).success).toBe(false);
  });

  it('takes a client-chosen v7 id on upload, lower-cased', () => {
    expect(uploadQuery.parse({ id: ID.toUpperCase(), name: 'pad.png' })).toEqual({
      id: ID,
      name: 'pad.png',
    });
    expect(uploadQuery.safeParse({ id: V4, name: 'pad.png' }).success).toBe(false);
  });

  it('answers a delete with the removal an Undo names, and lowers it on restore', () => {
    const removed = { id: ID, removal: OTHER, until: '2026-12-02T09:46:00.000000Z' };
    expect(attachmentRemovedSchema.parse(removed)).toEqual(removed);
    expect(restoreAttachmentSchema.parse({ removal: OTHER.toUpperCase() })).toEqual({
      removal: OTHER,
    });
  });

  it('lets a comment carry up to 20 held files', () => {
    expect(createCommentSchema.parse({ body: 'Same at Mill Lane.', attachments: [ID] })).toEqual({
      body: 'Same at Mill Lane.',
      attachments: [ID],
    });
    const many = Array.from({ length: ATTACHMENTS_PER_COMMENT + 1 }, () => ID);
    expect(createCommentSchema.safeParse({ body: 'x', attachments: many }).success).toBe(false);
  });

  it('knows the two attachment kinds of history', () => {
    const change = {
      kind: 'attachment_added',
      field: null,
      oldId: null,
      newId: ID,
      oldDisplay: null,
      newDisplay: 'pad-after-fix.png',
    };
    expect(historyChangeSchema.parse(change)).toEqual(change);
    expect(historyChangeSchema.parse({ ...change, kind: 'attachment_removed' }).kind).toBe(
      'attachment_removed',
    );
  });
});

describe('the link in stored text', () => {
  it('writes an image as an image and any other file as a link, escaping brackets', () => {
    expect(attachmentLink({ id: ID, name: 'pad-after-fix.png', look: 'image' })).toBe(
      `![pad-after-fix.png](/api/v1/attachments/${ID})`,
    );
    expect(attachmentLink({ id: ID, name: 'sizes [v2].csv', look: 'file' })).toBe(
      `[sizes \\[v2\\].csv](/api/v1/attachments/${ID})`,
    );
  });

  it('escapes a bracket in a name the same way wherever the link is written', () => {
    expect(escapeLabel('bay]7.jpg')).toBe('bay\\]7.jpg');
    expect(escapeLabel('a\\b[1].png')).toBe('a\\\\b\\[1\\].png');
    const link = attachmentLink({ id: ID, name: 'bay]7.jpg', look: 'image' });
    expect(link).toBe(`![bay\\]7.jpg](/api/v1/attachments/${ID})`);
    expect(attachmentIdsIn(link)).toEqual([ID]);
  });

  it('finds the ids a text links, once each, lower-cased, in order', () => {
    const text = [
      'Before the fix:',
      attachmentLink({ id: OTHER, name: 'a.png', look: 'image' }),
      `and [the sizes](/api/v1/attachments/${ID.toUpperCase()}) again ![a](/api/v1/attachments/${OTHER})`,
    ].join('\n');
    expect(attachmentIdsIn(text)).toEqual([OTHER, ID]);
  });

  it('finds a link with a title', () => {
    expect(attachmentIdsIn(`![a](/api/v1/attachments/${ID} "Before the fix")`)).toEqual([ID]);
  });

  it('reads the id of an address the editor or the reader draws, and nothing else', () => {
    expect(attachmentIdOf(`/api/v1/attachments/${ID.toUpperCase()}`)).toBe(ID);
    expect(attachmentIdOf(`/api/v1/attachments/${ID}/thumb`)).toBeNull();
    expect(attachmentIdOf(`https://example.com/api/v1/attachments/${ID}`)).toBeNull();
    expect(attachmentIdOf('blob:https://wilco.test/1234')).toBeNull();
  });

  it('ignores another address, a bare path and a malformed id', () => {
    expect(attachmentIdsIn(`https://example.com/api/v1/attachments/${ID}`)).toEqual([]);
    expect(attachmentIdsIn(`[a](https://example.com/api/v1/attachments/${ID})`)).toEqual([]);
    expect(attachmentIdsIn('[a](/api/v1/attachments/not-an-id)')).toEqual([]);
    expect(attachmentIdsIn(`[a](/api/v1/attachments/${ID}/download)`)).toEqual([]);
  });
});

describe('sizeWords', () => {
  it('says a size base 1024, as KB below a megabyte and MB with one decimal above', () => {
    expect(sizeWords(1)).toBe('1 KB');
    expect(sizeWords(4_000)).toBe('4 KB');
    expect(sizeWords(655_000)).toBe('640 KB');
    expect(sizeWords(Math.round(4.8 * 1024 * 1024))).toBe('4.8 MB');
    expect(sizeWords(25 * 1024 * 1024)).toBe('25 MB');
  });
});
