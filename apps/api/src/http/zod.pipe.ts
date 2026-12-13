import { type ArgumentMetadata, BadRequestException, type PipeTransform } from '@nestjs/common';
import * as z from 'zod';
import { validationFailed } from './api-error.js';

// Validates a parameter or a body with a classic or a `zod/mini` schema. A body answers 422 with one code word per field, a path or query value 400; neither ever says what was sent.
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.core.$ZodType<T>) {}

  transform(value: unknown, metadata?: ArgumentMetadata): T {
    const result = z.safeParse(this.schema, value);
    if (result.success) return result.data;
    const { issues } = result.error;
    if (metadata?.type === 'body') {
      // No prototype, so a client's key such as `constructor` or `__proto__` is an ordinary entry and is reported like any other.
      const fields: Record<string, string> = Object.create(null) as Record<string, string>;
      for (const issue of issues) {
        const path = issue.path.map(String).join('.');
        const keys =
          issue.code === 'unrecognized_keys'
            ? issue.keys.map((key) => (path ? `${path}.${key}` : key))
            : [path || '_'];
        for (const key of keys) fields[key] ??= issue.code;
      }
      throw validationFailed(fields);
    }
    const fields = [...new Set(issues.map((issue) => issue.path.map(String).join('.') || 'value'))];
    throw new BadRequestException({
      statusCode: 400,
      code: 'invalid_request',
      message: `Invalid ${fields.join(', ')}.`,
    });
  }
}

// A path id that must be a uuid (400 otherwise), lower-cased as the database answers ids and as the contracts take them in bodies, so a service compares it with either as it is.
export const uuidParam = new ZodPipe(z.uuid().transform((id) => id.toLowerCase()));
export const optionalUuidParam = new ZodPipe(
  z
    .uuid()
    .transform((id) => id.toLowerCase())
    .optional(),
);
