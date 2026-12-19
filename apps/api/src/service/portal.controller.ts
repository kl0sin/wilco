import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  Body,
  Controller,
  Get,
  Param,
  type PipeTransform,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  type CreatePortalReply,
  createPortalReplySchema,
  type CreatePortalRequest,
  createPortalRequestSchema,
  lookOf,
  type PortalFile,
  type PortalMe,
  type PortalMessage,
  type PortalProject,
  type PortalRequest,
  type PortalRequestList,
  type PortalUploadQuery,
  portalUploadQuery,
} from '@wilco/contracts';
import { CurrentPortal, Portal, type PortalCaller, refusePortal } from '../access/portal.js';
import { UPLOAD_TYPE, contentType } from '../attachments/upload-type.js';
import { optionalUuidParam, ZodPipe } from '../http/zod.pipe.js';
import { kindNotAllowed } from '../issues/attachment.service.js';
import { cut, type FileResponse, sendStored, TYPES } from '../issues/attachments.controller.js';
import { PortalService } from './portal.service.js';

// A request's number per company; anything else is a request that is not there.
export const requestNumber: PipeTransform<string, number> = {
  transform(value) {
    if (!/^[1-9]\d{0,8}$/.test(value)) throw refusePortal.notFound();
    return Number(value);
  },
};
// A file's id; anything else is a file that is not there.
const fileId: PipeTransform<string, string> = {
  transform(value) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
      throw refusePortal.notFound();
    return value.toLowerCase();
  },
};

// The support portal's API (Customer Service design, "The portal API"): a customer session, or a team member's read-only preview (the guard refuses its writes with 405), and nothing else.
@Portal()
@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get('me')
  me(@CurrentPortal() portal: PortalCaller): Promise<PortalMe> {
    return this.portal.me(portal);
  }

  @Get('projects')
  projects(@CurrentPortal() portal: PortalCaller): Promise<PortalProject[]> {
    return this.portal.projects(portal);
  }

  @Get('requests')
  requests(
    @CurrentPortal() portal: PortalCaller,
    @Query('project', optionalUuidParam) project: string | undefined,
    @Query('cursor') cursor: string | undefined,
  ): Promise<PortalRequestList> {
    return this.portal.requests(portal, project, cursor);
  }

  @Post('requests')
  create(
    @CurrentPortal() portal: PortalCaller,
    @Body(new ZodPipe(createPortalRequestSchema)) body: CreatePortalRequest,
  ): Promise<PortalRequest> {
    return this.portal.create(portal, body);
  }

  @Get('requests/:number')
  request(
    @CurrentPortal() portal: PortalCaller,
    @Param('number', requestNumber) number: number,
  ): Promise<PortalRequest> {
    return this.portal.request(portal, number);
  }

  @Post('requests/:number/replies')
  reply(
    @CurrentPortal() portal: PortalCaller,
    @Param('number', requestNumber) number: number,
    @Body(new ZodPipe(createPortalReplySchema)) body: CreatePortalReply,
  ): Promise<PortalMessage> {
    return this.portal.reply(portal, number, body.text);
  }

  // The body is the file itself, as the team's uploads are.
  @Post('requests/:number/files')
  async upload(
    @CurrentPortal() portal: PortalCaller,
    @Param('number', requestNumber) number: number,
    @Query(new ZodPipe(portalUploadQuery)) query: PortalUploadQuery,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<PortalFile> {
    if (contentType(request) !== UPLOAD_TYPE) throw kindNotAllowed();
    try {
      return await this.portal.upload(portal, number, query, request);
    } catch (error) {
      throw cut(error, request, response, this.portal.maxBytes);
    }
  }

  // Served as the team's files are: an image as its re-encoded copy, a video inline, anything else as a download.
  @Get('files/:id')
  async file(
    @CurrentPortal() portal: PortalCaller,
    @Param('id', fileId) id: string,
    @Res() response: FileResponse,
  ): Promise<void> {
    const file = await this.portal.file(portal, id);
    const look = lookOf(file.kind);
    if (look === 'image')
      return sendStored(this.portal.dir, response, file, `${file.id}.view`, 'image/webp', true);
    sendStored(this.portal.dir, response, file, file.id, TYPES[file.kind], look === 'video');
  }

  // The original as a download, as the team's `/download`: the viewer's Download, never the re-encoded picture under the original's name.
  @Get('files/:id/download')
  async download(
    @CurrentPortal() portal: PortalCaller,
    @Param('id', fileId) id: string,
    @Res() response: FileResponse,
  ): Promise<void> {
    const file = await this.portal.file(portal, id);
    sendStored(this.portal.dir, response, file, file.id, TYPES[file.kind], false);
  }

  @Get('files/:id/thumb')
  async thumb(
    @CurrentPortal() portal: PortalCaller,
    @Param('id', fileId) id: string,
    @Res() response: FileResponse,
  ): Promise<void> {
    const file = await this.portal.file(portal, id);
    if (!file.thumb) throw refusePortal.notFound();
    sendStored(this.portal.dir, response, file, `${file.id}.thumb`, 'image/webp', true);
  }
}
