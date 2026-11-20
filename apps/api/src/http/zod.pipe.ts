import { BadRequestException, type PipeTransform } from '@nestjs/common';
import * as z from 'zod';

// Validates a parameter or a body with a classic or a `zod/mini` schema. The answer names the fields that failed, never what was sent in them.
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.core.$ZodType<T>) {}

  transform(value: unknown): T {
    const result = z.safeParse(this.schema, value);
    if (result.success) return result.data;
    const fields = [
      ...new Set(result.error.issues.map((issue) => issue.path.map(String).join('.') || 'value')),
    ];
    throw new BadRequestException({
      statusCode: 400,
      code: 'invalid_request',
      message: `Invalid ${fields.join(', ')}.`,
    });
  }
}
