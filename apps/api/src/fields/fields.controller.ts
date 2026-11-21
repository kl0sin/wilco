import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  type ChangeField,
  changeFieldSchema,
  type CreateField,
  createFieldSchema,
  type CustomField,
  type Versioned,
  versionedSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { CustomFieldService } from './custom-field.service.js';

@Controller('fields')
export class FieldsController {
  constructor(private readonly fields: CustomFieldService) {}

  @Get()
  list(@CurrentAccess() access: Access): Promise<CustomField[]> {
    return this.fields.list(access);
  }

  @Post()
  create(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(createFieldSchema)) body: CreateField,
  ): Promise<CustomField> {
    return this.fields.create(access, body);
  }

  @Patch(':fieldId')
  change(
    @CurrentAccess() access: Access,
    @Param('fieldId', uuidParam) fieldId: string,
    @Body(new ZodPipe(changeFieldSchema)) body: ChangeField,
  ): Promise<CustomField> {
    return this.fields.change(access, fieldId, body);
  }

  @Post(':fieldId/retire')
  @HttpCode(200)
  retire(
    @CurrentAccess() access: Access,
    @Param('fieldId', uuidParam) fieldId: string,
    @Body(new ZodPipe(versionedSchema)) body: Versioned,
  ): Promise<CustomField> {
    return this.fields.retire(access, fieldId, body.version);
  }

  @Post(':fieldId/restore')
  @HttpCode(200)
  restore(
    @CurrentAccess() access: Access,
    @Param('fieldId', uuidParam) fieldId: string,
    @Body(new ZodPipe(versionedSchema)) body: Versioned,
  ): Promise<CustomField> {
    return this.fields.restore(access, fieldId, body.version);
  }
}
