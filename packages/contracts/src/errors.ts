import * as z from 'zod/mini';

// The body of every error wilco's own routes send. `fields` comes with `validation_failed`, `version` with `version_conflict`.
export const apiErrorSchema = z.object({
  statusCode: z.number(),
  code: z.string(),
  message: z.string(),
  fields: z.optional(z.record(z.string(), z.string())),
  version: z.optional(z.number()),
});

export type ApiError = z.infer<typeof apiErrorSchema>;
