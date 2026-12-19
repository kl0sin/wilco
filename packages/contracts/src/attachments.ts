import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { storable } from './projects.js';

// Attachments (attachments design, 2026-12-02). Files on an issue: added by "Attach a file", a drop, a paste, or with a comment; served only through the API behind the issue's read rule.

/* ===== Kinds ===== */

/** A stored file's kind. The first bytes allow a set of kinds (a PNG signature `png`; `PK\x03\x04` `zip` or `office`; CFB `office`; `ftyp` at 4 `mp4` for the brands isom, iso2, mp41, mp42, avc1, `M4V ` and dash, `quicktime` for `qt  `, nothing for any other brand; valid UTF-8 without NUL `text`, `csv`, `json`, `svg` or `html`), and `kindByName(name)` must be in that set, else 415 `kind_not_allowed`; the stored kind is the name's. So a PNG named `.exe` or `.jpg`, a ZIP named `.jar` and a text named `.bat` are all refused: the name a file is downloaded under always matches its bytes. The client's type is never read. */
export const attachmentKindSchema = z.enum([
  'png',
  'jpeg',
  'gif',
  'webp',
  'pdf',
  'mp4',
  'webm',
  'quicktime',
  'text',
  'csv',
  'json',
  'zip',
  'office',
  'svg', // stored, served as a download only, never drawn
  'html', // stored, served as a download only, never drawn
]);
export type AttachmentKind = z.infer<typeof attachmentKindSchema>;

/** How the web draws a file: a picture (image, PDF, video) in the strip and the viewer, any other file as a row that downloads. */
export const attachmentLookSchema = z.enum(['image', 'pdf', 'video', 'file']);
export type AttachmentLook = z.infer<typeof attachmentLookSchema>;

const LOOKS: Readonly<Record<AttachmentKind, AttachmentLook>> = {
  png: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  pdf: 'pdf',
  mp4: 'video',
  webm: 'video',
  quicktime: 'video',
  text: 'file',
  csv: 'file',
  json: 'file',
  zip: 'file',
  office: 'file',
  svg: 'file',
  html: 'file',
};
export const lookOf = (kind: AttachmentKind): AttachmentLook => LOOKS[kind];

/** The browser's check before anything is sent, by the name's extension (the server checks the bytes again): the kind a name would be, or null for "This kind is not allowed.". Also the picker's `accept`. */
export const ATTACHMENT_EXTENSIONS: Readonly<Record<string, AttachmentKind>> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  gif: 'gif',
  webp: 'webp',
  pdf: 'pdf',
  mp4: 'mp4',
  m4v: 'mp4',
  webm: 'webm',
  mov: 'quicktime',
  txt: 'text',
  log: 'text',
  md: 'text',
  csv: 'csv',
  json: 'json',
  zip: 'zip',
  docx: 'office',
  xlsx: 'office',
  pptx: 'office',
  odt: 'office',
  ods: 'office',
  odp: 'office',
  doc: 'office',
  xls: 'office',
  ppt: 'office',
  svg: 'svg',
  html: 'html',
  htm: 'html',
};
export function kindByName(name: string): AttachmentKind | null {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return null;
  return ATTACHMENT_EXTENSIONS[name.slice(dot + 1).toLowerCase()] ?? null;
}
export const ATTACHMENT_ACCEPT = Object.keys(ATTACHMENT_EXTENSIONS)
  .map((extension) => `.${extension}`)
  .join(',');

/* ===== The attachment as read ===== */

export const ATTACHMENT_NAME_MAX = 255;
/** A file's name as stored and shown: trimmed, no control character, no path. */
export const attachmentNameSchema = z
  .string()
  .check(
    z.trim(),
    z.minLength(1),
    z.maxLength(ATTACHMENT_NAME_MAX),
    storable(),
    z.regex(/^[^\u0001-\u001f\u007f/\\]*$/),
  );

/** `GET /issues/:key/attachments` items, the upload's and the restore's answer. Newest first in a list. */
export const attachmentSchema = z.object({
  id: z.uuid(),
  issueKey: z.string(),
  name: z.string(),
  kind: attachmentKindSchema,
  look: attachmentLookSchema,
  size: z.int().check(z.minimum(1)), // bytes of the stored original, as the server counted them (a JPEG, PNG or WebP after its metadata was dropped)
  thumb: z.boolean(), // a thumbnail at `attachmentThumbPath`: an image always, a PDF or a video once its poster came
  inDescription: z.boolean(), // the description's text links it: left out of the strip, drawn in the text
  commentId: z.nullable(z.uuid()), // the comment that carries it, drawn under that comment and in the strip
  uploader: personRefSchema,
  addedAt: z.iso.datetime(),
  mayDelete: z.boolean(), // the uploader, the project's Admins, the organisation's Owners and Admins
  // A picture's size in pixels as stored (one frame of an animation), null for any other file; optional so the web's older fixtures still parse: the reader reserves the picture's box before it loads, so nothing below it moves.
  width: z.optional(z.nullable(z.int().check(z.minimum(1)))),
  height: z.optional(z.nullable(z.int().check(z.minimum(1)))),
  // Sent by the customer side of a request through the portal: the description card's strip shows these in a group of their own. Optional so the web's older fixtures still parse.
  fromCustomer: z.optional(z.boolean()),
  held: z.boolean(), // the caller's own file pasted into an editor or an unsent comment and not taken yet: the list shows it to its uploader only, so a draft that came back from storage draws its pictures; the strip, the viewer's walk, the rows and MCP leave it out
});
export type Attachment = z.infer<typeof attachmentSchema>;

/** `GET /issues/:key/attachments`: the live files, the caller's own held files (`held: true`) among them, and the limit the web checks before sending (an environment setting, 25 MB by default). */
export const attachmentListSchema = z.object({
  items: z.array(attachmentSchema),
  maxBytes: z.int().check(z.minimum(1)),
});
export type AttachmentList = z.infer<typeof attachmentListSchema>;

/* ===== Commands ===== */

/** `POST /issues/:key/attachments?id=…&name=…[&held=true]`, the file as the raw body. The web sets `Content-Type: application/octet-stream` itself (`XMLHttpRequest.send(file)` would send the file's own type, and `application/json` would go to Nest's JSON parser); any other type is 415 `kind_not_allowed` before a byte is read. `id`: chosen by the client (the editor's Image node and the comment's row need the address before the answer), as `createCommentSchema.id`: a retry with the same id by the same caller on the same issue answers the stored file; an id of any other file is 404 `attachment_not_found`. `held`: pasted or dropped into an open editor, or added to an unsent comment; only its uploader sees and reads it until a saved description or a sent comment takes it, and it is swept a day later if none does. Answers 201 `attachmentSchema`. */
export const uploadQuery = z.strictObject({
  id: z.optional(z.uuidv7().check(z.toLowerCase())),
  name: attachmentNameSchema,
  held: z.optional(z.literal('true')),
});
export type UploadQuery = z.infer<typeof uploadQuery>;

/** `DELETE /attachments/:id` (`mayDelete`): 200 with the removal an Undo names, as a board move's Undo names its move. The bytes are kept until `until`. A second delete by the same caller answers as the first; by anyone else it is 404 `attachment_not_found`. */
export const attachmentRemovedSchema = z.object({
  id: z.uuid(),
  removal: z.uuid(), // the request id of the `attachment_removed` event
  until: z.iso.datetime(),
});
export type AttachmentRemoved = z.infer<typeof attachmentRemovedSchema>;

/** `POST /attachments/:id/restore`: the Undo, only by the person who deleted it while they still `mayDelete` (anyone else, a removal that does not match, or a file removed with its comment: 404 `attachment_not_found`; the removal id reaches every reader in history, so it is no secret). Answers 200 `attachmentSchema`; after `until`, 409 `undo_expired`. */
export const restoreAttachmentSchema = z.strictObject({ removal: z.uuid().check(z.toLowerCase()) });
export type RestoreAttachment = z.infer<typeof restoreAttachmentSchema>;

/** Files sent with a comment (`createCommentSchema.attachments`): the caller's held files of that issue; any other id is 422 `attachments: 'not_held'`, after the comment's repeat rule (a retry with the same comment id answers the stored comment, its files already taken). */
export const ATTACHMENTS_PER_COMMENT = 20;
export const attachmentIdsSchema = z
  .array(z.uuid().check(z.toLowerCase()))
  .check(z.maxLength(ATTACHMENTS_PER_COMMENT));

/** `PUT /attachments/:id/poster` (the uploader): a PDF's first page or a video's first frame drawn by the uploader's browser, sent with `Content-Type: image/png` or `image/jpeg` (any other type 415), re-encoded by the server into the thumbnail. 204; a second poster is ignored (204 too). */
export const POSTER_MAX_BYTES = 2 * 1024 * 1024;

/** The codes of a refused file. `too_large` is 413 and `kind_not_allowed` 415, both before anything is stored; the web checks both before sending ("Too large: 25 MB at most.", "This kind is not allowed."). */
export const attachmentRefusalSchema = z.enum([
  'too_large',
  'kind_not_allowed',
  'attachment_not_found', // 404: missing, held by someone else, deleted, or on an issue the caller cannot read
  'undo_expired', // 409
]);
export type AttachmentRefusal = z.infer<typeof attachmentRefusalSchema>;

/* ===== Addresses and the link in stored text ===== */

export const ATTACHMENT_PATH = '/api/v1/attachments/';
/** Inline for an image (the re-encoded one) and a video (with Range); a download for anything else. */
export const attachmentPath = (id: string): string => `${ATTACHMENT_PATH}${id}`;
/** The original bytes, always as a download. */
export const attachmentDownloadPath = (id: string): string => `${ATTACHMENT_PATH}${id}/download`;
export const attachmentThumbPath = (id: string): string => `${ATTACHMENT_PATH}${id}/thumb`;

/** A name as a Markdown link's label: `\`, `[` and `]` escaped. `attachmentLink` uses it, and so must the editor's Image and link serialisers, so a name like `bay]7.jpg` saves the same bytes however it got into the text. */
export const escapeLabel = (name: string): string => name.replace(/[\\[\]]/g, (c) => `\\${c}`);
/** The Markdown a description or a comment stores for a file: an image as `![name](/api/v1/attachments/<id>)`, which the editor draws as an image; any other file as a link `[name](…)`. */
export function attachmentLink(attachment: Pick<Attachment, 'id' | 'name' | 'look'>): string {
  const label = `[${escapeLabel(attachment.name)}](${attachmentPath(attachment.id)})`;
  return attachment.look === 'image' ? `!${label}` : label;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
// The address, then an optional title (`"…"`), then the closing parenthesis.
const LINKED = new RegExp(String.raw`\]\(\/api\/v1\/attachments\/(${UUID})(?:\s+"[^"]*")?\)`, 'gi');
const ADDRESS = new RegExp(String.raw`^\/api\/v1\/attachments\/(${UUID})$`, 'i');
/** The ids a text links, each once, lower-cased, in order. The API binds them on save (the description's, a comment's post and edit). A link written inside code counts too: this is a pattern, not a Markdown parse. */
export function attachmentIdsIn(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(LINKED), (match) => match[1]!.toLowerCase()))];
}
/** The id an image's `src` or a link's `href` names, lower-cased, or null for any other address: the web draws such an address only when the id is in the issue's live list. Pass the raw address (the Markdown token's `href`, the node's `src` attribute, `getAttribute('src')`), never the DOM's `.src` or `.href` property, which is absolute and gives null. */
export function attachmentIdOf(address: string): string | null {
  return ADDRESS.exec(address)?.[1]?.toLowerCase() ?? null;
}

/* ===== Words ===== */

const MB = 1024 * 1024;
/** A size as the web and MCP's "Files:" line say it, base 1024: "4 KB" (1 KB at least), "640 KB", "4.8 MB". */
export const sizeWords = (bytes: number): string =>
  bytes < MB
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / MB).toFixed(1).replace(/\.0$/, '')} MB`;
