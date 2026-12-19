import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  type Attachment,
  type AttachmentKind,
  type AttachmentList,
  type AttachmentRemoved,
  lookOf,
  POSTER_MAX_BYTES,
  type RestoreAttachment,
  restoreAttachmentSchema,
  type UploadQuery,
  uploadQuery,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess, Public } from '../access/auth.guard.js';
import { Stopped, TooLarge } from '../attachments/storage.js';
import { POSTER_TYPES, UPLOAD_TYPE, contentType } from '../attachments/upload-type.js';
import { apiError, isApiError } from '../http/api-error.js';
import { sendError } from '../http/error-body.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { FileLinkService } from '../mcp/file-links.js';
import {
  AttachmentService,
  attachmentNotFound,
  kindNotAllowed,
  type Served,
  tooLarge,
} from './attachment.service.js';

// Express's response, as much of it as the file routes use (no @types/express in this package).
export type FileResponse = ServerResponse & {
  attachment(name: string): unknown;
  sendFile(
    path: string,
    options: { root: string; cacheControl: boolean; dotfiles: 'deny' },
    done: (error?: Error & { status?: number; headers?: Record<string, string> }) => void,
  ): void;
};

// The type a file is served with, from its sniffed kind, never the client's. SVG and HTML are only ever bytes to save.
export const TYPES: Record<AttachmentKind, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  quicktime: 'video/quicktime',
  text: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json',
  zip: 'application/zip',
  office: 'application/octet-stream',
  svg: 'application/octet-stream',
  html: 'application/octet-stream',
};

// The files and their commands (attachments design, "Routes" and "Security headers"). Session only, behind the AuthGuard and its Origin check like every Nest route.
@Controller()
export class AttachmentsController {
  constructor(
    private readonly attachments: AttachmentService,
    private readonly links: FileLinkService,
  ) {}

  @Get('issues/:key/attachments')
  list(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<AttachmentList> {
    response.setHeader('Cache-Control', 'no-store');
    return this.attachments.list(access, key);
  }

  // 201 with the new file, 200 with the stored one when the same id comes again. The body is the file itself, read here as a stream.
  @Post('issues/:key/attachments')
  async upload(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(uploadQuery)) query: UploadQuery,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<Attachment> {
    if (contentType(request) !== UPLOAD_TYPE) throw kindNotAllowed();
    try {
      const { attachment, created } = await this.attachments.upload(access, key, query, request);
      response.statusCode = created ? 201 : 200;
      return attachment;
    } catch (error) {
      throw cut(error, request, response, this.attachments.maxBytes);
    }
  }

  @Get('attachments/:id')
  async view(
    @CurrentAccess() access: Access,
    @Param('id') id: string,
    @Res() response: FileResponse,
  ): Promise<void> {
    const file = await this.attachments.file(access, id);
    const look = lookOf(file.kind);
    if (look === 'image') return this.send(response, file, `${file.id}.view`, 'image/webp', true);
    return this.send(response, file, file.id, TYPES[file.kind], look === 'video');
  }

  @Get('attachments/:id/download')
  async download(
    @CurrentAccess() access: Access,
    @Param('id') id: string,
    @Res() response: FileResponse,
  ): Promise<void> {
    const file = await this.attachments.file(access, id);
    this.send(response, file, file.id, TYPES[file.kind], false);
  }

  @Get('attachments/:id/thumb')
  async thumb(
    @CurrentAccess() access: Access,
    @Param('id') id: string,
    @Res() response: FileResponse,
  ): Promise<void> {
    const file = await this.attachments.file(access, id);
    if (!file.thumb) throw attachmentNotFound();
    this.send(response, file, `${file.id}.thumb`, 'image/webp', true);
  }

  @Put('attachments/:id/poster')
  @HttpCode(204)
  async poster(
    @CurrentAccess() access: Access,
    @Param('id') id: string,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    if (!POSTER_TYPES.includes(contentType(request))) throw kindNotAllowed();
    try {
      await this.attachments.poster(access, id, request);
    } catch (error) {
      throw cut(error, request, response, POSTER_MAX_BYTES);
    }
  }

  @Delete('attachments/:id')
  remove(@CurrentAccess() access: Access, @Param('id') id: string): Promise<AttachmentRemoved> {
    return this.attachments.remove(access, id);
  }

  @Post('attachments/:id/restore')
  @HttpCode(200)
  restore(
    @CurrentAccess() access: Access,
    @Param('id') id: string,
    @Body(new ZodPipe(restoreAttachmentSchema)) body: RestoreAttachment,
  ): Promise<Attachment> {
    return this.attachments.restore(access, id, body);
  }

  // MCP's upload link (attachments design, "Over MCP"): no session, the signed link is the credential, read before any byte. Any type is taken (`uploadType` keeps a form type from Nest's parsers, as `curl --data-binary` sends one); the bytes are sniffed as every upload's. The link's own id makes one file at most: a second PUT answers that file without reading its body.
  @Public()
  @Put('mcp-files/:ticket')
  async uploadByLink(
    @Param('ticket') value: string,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<Attachment> {
    const opened = await this.links.open(value, 'up', request.headers, response);
    const { k: key, n: name, s: size } = opened?.ticket ?? {};
    if (!opened || key === undefined || name === undefined || size === undefined)
      throw linkNotValid();
    const query = {
      id: opened.ticket.f,
      name,
      ...(opened.ticket.h ? { held: 'true' as const } : {}),
    };
    try {
      const { attachment, created } = await this.attachments.upload(
        opened.access,
        key,
        query,
        request,
        size,
      );
      response.statusCode = created ? 201 : 200;
      return attachment;
    } catch (error) {
      const cutAt = cut(error, request, response, size);
      throw isApiError(cutAt, 'too_large')
        ? apiError(413, 'too_large', `Larger than the ${size} bytes this link was asked for.`)
        : cutAt;
    }
  }

  // MCP's download link: the original as a download, read by the token's access now.
  @Public()
  @Get('mcp-files/:ticket')
  async downloadByLink(
    @Param('ticket') value: string,
    @Req() request: IncomingMessage,
    @Res() response: FileResponse,
  ): Promise<void> {
    const opened = await this.links.open(value, 'down', request.headers, response);
    if (!opened) throw linkNotValid();
    const file = await this.attachments.file(opened.access, opened.ticket.f);
    // A link is a bearer capability: no cache on the way keeps the file or its answer.
    this.send(response, file, file.id, TYPES[file.kind], false, 'no-store');
  }

  private send(
    response: FileResponse,
    file: Served,
    stored: string,
    type: string,
    inline: boolean,
    cache = 'private, no-cache',
  ): void {
    sendStored(this.attachments.dir, response, file, stored, type, inline, cache);
  }
}

// A file response (design, "Security headers"): the sniffed type, nosniff, the name in Content-Disposition (inline only for the re-encoded picture, the thumbnail and a video), a sandbox of its own, same-origin only, and asked again each time so the read rule runs (the ETag answers 304). The stored file is named by the row's id under the directory, never by the URL.
export function sendStored(
  dir: string,
  response: FileResponse,
  file: Served,
  stored: string,
  type: string,
  inline: boolean,
  cache = 'private, no-cache',
): void {
  response.attachment(file.name);
  if (inline)
    response.setHeader(
      'Content-Disposition',
      String(response.getHeader('Content-Disposition')).replace(/^attachment/, 'inline'),
    );
  response.setHeader('Content-Type', type);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  response.setHeader('Cache-Control', cache);
  response.sendFile(stored, { root: dir, cacheControl: false, dotfiles: 'deny' }, (error) => {
    if (!error || response.headersSent) return;
    if (error.status === 416) {
      response.statusCode = 416;
      response.setHeader('Content-Range', error.headers?.['Content-Range'] ?? '');
      response.end();
      return;
    }
    // Bytes gone under a live row (a purge racing a read): as missing.
    const body = attachmentNotFound().getResponse() as {
      statusCode: number;
      code: string;
      message: string;
    };
    sendError(response, body);
  });
}

// A body cut at the limit: the 413 is written, then the connection dropped so the rest is never read (as the auth body limit does). A body the client stopped sending has nobody to answer.
export function cut(
  error: unknown,
  request: IncomingMessage,
  response: ServerResponse,
  max: number,
) {
  if (error instanceof TooLarge) {
    response.setHeader('Connection', 'close');
    response.once('finish', () => request.destroy());
    return tooLarge(max);
  }
  if (error instanceof Stopped) return apiError(400, 'upload_stopped', 'The upload stopped.');
  return error;
}

// One answer for every link that does not work: ended, tampered, of another kind, or of a token that no longer works.
const linkNotValid = () =>
  apiError(
    403,
    'link_not_valid',
    'This link has ended or is not valid. Ask your assistant for a new one (call get_attachment or request_upload again).',
  );
