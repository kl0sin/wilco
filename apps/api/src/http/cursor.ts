import * as z from 'zod';
import { apiError } from './api-error.js';

export const invalidCursor = () => apiError(400, 'invalid_cursor', 'The cursor is not valid.');

// A cursor is opaque to clients: base64url of a JSON array.
export const encodeCursor = (value: unknown[]): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

// Checked in full before a query sees it: whatever fails, `JSON.parse` included, is 400 `invalid_cursor`.
export function decodeCursor<T>(cursor: string, schema: z.ZodType<T>): T {
  try {
    return schema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch {
    throw invalidCursor();
  }
}

// A row id of a `bigint` column, as text.
export const bigintId = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine((id) => BigInt(id) <= 9223372036854775807n);
